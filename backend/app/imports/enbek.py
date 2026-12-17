"""Single public vacancy cards only. Never fetch a caller-controlled host or redirect."""

import asyncio
import ipaddress
import json
import re
import socket
from typing import Any

import httpx
from bs4 import BeautifulSoup

HOST = "www.enbek.kz"
CARD = re.compile(
    r"https://(?:www\.)?enbek\.kz(/ru/vacancy/[a-zA-Z0-9_(),.\-]+~(\d{1,15}))/?"
)
FALLBACK = "Карточка Enbek.kz недоступна. Вставьте оригинальный текст вакансии."


async def fetch(path: str) -> bytes:
    async with asyncio.timeout(10):
        addresses = await asyncio.get_running_loop().getaddrinfo(
            HOST, 443, type=socket.SOCK_STREAM
        )
        ips = [ipaddress.ip_address(str(a[4][0])) for a in addresses]
        if not ips or any(not ip.is_global or ip.is_multicast for ip in ips):
            raise ValueError("Недопустимый адрес источника")
        ip = min(ips, key=lambda i: i.version)
        address = str(ip) if ip.version == 4 else f"[{ip}]"
        async with httpx.AsyncClient(
            timeout=6, follow_redirects=False, trust_env=False
        ) as client:
            async with client.stream(
                "GET",
                f"https://{address}{path}",
                headers={
                    "Host": HOST,
                    "User-Agent": "Qadam/0.2",
                    "Accept-Encoding": "identity",
                },
                extensions={"sni_hostname": HOST},
            ) as response:
                if (
                    response.status_code != 200
                    or not response.headers.get("content-type", "").startswith(
                        "text/html"
                    )
                    or response.headers.get("content-encoding", "identity")
                    != "identity"
                ):
                    raise ValueError(FALLBACK)
                data = bytearray()
                async for chunk in response.aiter_bytes():
                    data.extend(chunk)
                    if len(data) > 2_000_000:
                        raise ValueError(FALLBACK)
                return bytes(data)


def enbek(url: str) -> dict[str, Any]:
    match = CARD.fullmatch(url.strip())
    if not match:
        raise ValueError(
            "Нужна ссылка https://www.enbek.kz/ru/vacancy/…~номер без параметров"
        )
    path, identifier = match.groups()
    try:
        html = asyncio.run(fetch(path))
        soup = BeautifulSoup(html.decode("utf-8"), "html.parser")
        posting = next(
            item
            for script in soup.select('script[type="application/ld+json"]')
            if isinstance(item := json.loads(script.get_text()), dict)
            and item.get("@type") == "JobPosting"
        )
        card = soup.select_one(".bordered-box.item")
        if not card or str(posting["identifier"]["value"]) != identifier:
            raise ValueError(FALLBACK)
        for tag in card.select("button,.action,script,style"):
            tag.decompose()
        raw = card.get_text("\n", strip=True)
        location = (
            posting.get("jobLocation", {})
            .get("address", {})
            .get("addressLocality", "")
            .split("/")
        )
        sections = {
            label.get_text(strip=True): value.get_text(" ", strip=True)
            for line in card.select(".single-line")
            if (label := line.select_one(".label"))
            and (value := line.select_one(".value"))
        }
        price = card.select_one(".price")
        salary = {
            ("salary_min" if key == "от" else "salary_max"): int("".join(value.split()))
            for key, value in re.findall(
                r"(от|до)\s*([\d\s]+)", price.get_text() if price else ""
            )
        }
        return dict(
            source="enbek.kz",
            source_url=f"https://{HOST}{path}",
            external_id=identifier,
            title=posting["title"],
            employer=posting["hiringOrganization"]["name"],
            raw_text=raw,
            published_at=posting.get("datePosted"),
            employment_type=posting.get("employmentType"),
            region=location[0],
            city=location[-1] if len(location) > 1 else None,
            experience=posting.get("experienceRequirements"),
            requirements=sections.get("Требования")
            or posting.get("educationRequirements"),
            responsibilities=sections.get("Должностные обязанности"),
            **salary,
        )
    except (
        httpx.HTTPError,
        OSError,
        ValueError,
        AttributeError,
        KeyError,
        TypeError,
        StopIteration,
    ) as exc:
        raise ValueError(FALLBACK) from exc
