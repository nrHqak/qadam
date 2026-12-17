"""Controlled names. A match on equipment alone never merges two actions."""

import re
import unicodedata
from collections.abc import Iterator
from difflib import SequenceMatcher

from app.ai.contracts import Citation, Extraction, Finding, Snippet, Verdict

PLC = [
    "ПЛК",
    "PLC",
    "Programmable Logic Controller",
    "Программируемый логический контроллер",
]
OBJECTS = {
    "ПЛК": r"\b(?:плк|plcs?|programmable logic controllers?|программируем\w* логическ\w* контроллер\w*|бағдарламаланатын логикалық контроллер\w*)\b",
    "SCADA": r"\bscada\b",
    "АСУ ТП": r"\bасу\s*тп\b",
    "КИПиА": r"\bкип\s*и\s*а\b",
    "RTU": r"\brtu\b",
    "DCS": r"\bdcs\b",
    "Modbus": r"\bmodbus\b",
    "HMI": r"\bhmi\b",
    "приборов": r"\b(?:прибор\w*|измерительн\w* прибор\w*|instruments?)\b",
    "оборудования": r"\b(?:оборудовани\w*|equipment|жабдық\w*)\b",
    "датчиков": r"\b(?:датчик\w*|sensors?)\b",
    "схем": r"\bсхем\w*\b",
    "исполнительных механизмов": r"исполнительн\w* механизм\w*",
    "калибраторов": r"\bкалибратор\w*",
    "промышленных протоколов": r"протокол\w* промышленн\w* связи",
    "программ ПНР": r"программ\w* пнр",
    "электроустановок": r"электроустанов\w*",
}
ACTIONS = {
    "diagnose": (
        "Диагностика",
        r"диагност\w*|поиск неисправност\w*|diagnos\w*|troubleshoot\w*|ақауларды анықтау",
    ),
    "program": (
        "Программирование",
        r"программир(?!уем)\w*|program(?:ming)?\b|бағдарламалау",
    ),
    "connect": ("Подключение", r"подключ\w*|connect\w*|сымдарды қосу"),
    "maintain": ("Обслуживание", r"обслуж\w*|maint(?:ain\w*|enance)"),
    "calibrate": ("Калибровка", r"калибро[вт]\w*|calibrat\w*"),
    "verify": ("Поверка", r"поверк\w*|поверять"),
    "select": ("Подбор", r"подбор\w*|подбират\w*|выбор\w*"),
    "design": ("Проектирование", r"проектир\w*|design\w*"),
    "develop": ("Разработка", r"разработ\w*|develop\w*"),
    "inspect": ("Контроль состояния", r"контрол\w* состояния|осмотр\w*|inspect\w*"),
    "configure": ("Настройка", r"настро[йи]\w*|configur\w*"),
    "install": ("Монтаж", r"монтаж\w*|монтир\w*|install\w*"),
    "read": ("Чтение", r"чита\w*|чтение|read\w*"),
    "use": ("Применение", r"примен\w*|работ[аы] с|использ\w*|operate\w*"),
    "know": ("Знание", r"зна(?:ть|ни\w*)|устройств[оа]|know\w*|білу"),
    "mention": ("Упоминание", r"mention|упоминание"),
}


def norm(value: str) -> str:
    return " ".join(
        unicodedata.normalize("NFKC", value).lower().replace("ё", "е").split()
    )


def object_name(value: str) -> str:
    text = norm(value)
    for label, pattern in OBJECTS.items():
        if re.fullmatch(pattern, text):
            return label
    return text


def canonical(f: Finding) -> Finding:
    if f.category not in ("hard", "tool"):
        return f
    action = norm(f.action)
    action = next(
        (k for k, (_, pattern) in ACTIONS.items() if re.fullmatch(pattern, action)),
        action,
    )
    obj = object_name(f.object)
    name = f.name
    if action in ACTIONS and obj in OBJECTS:
        name = obj if action == "mention" else ACTIONS[action][0] + " " + obj
    return f.model_copy(update={"action": action, "object": obj, "name": name})


def key(f: Finding) -> tuple[str, str, str]:
    return (f.category, norm(f.action), norm(f.object))


def candidate(a: Finding, b: Finding) -> float:
    if key(a) == key(b):
        return 1
    return SequenceMatcher(None, norm(a.name), norm(b.name)).ratio()


def verify_pair(a: Finding, b: Finding) -> Verdict:
    same = key(a) == key(b)
    return Verdict(
        related=same,
        explanation="Совпадают действие и объект."
        if same
        else "Близкая терминология. Эквивалентность требует проверки.",
    )


def clauses(text: str) -> Iterator[str]:
    # Keep shared objects ("диагностика и обслуживание ПЛК"), but
    # split independent operations before associating actions and equipment.
    for sentence in re.split(r"[;\n.!?]+", text):
        start = 0
        for delim in re.finditer(r",\s+|\s+(?:и|and)\s+", sentence, re.I):
            left = sentence[start : delim.start()]
            right = sentence[delim.end() :]
            first = norm(left)
            last = norm(right)
            split = any(re.match(pattern, last) for _, pattern in ACTIONS.values())
            has_object = any(re.search(pattern, first) for pattern in OBJECTS.values())
            if (
                (has_object and split)
                or re.match(r"умение|подбор|желательн|сертификат|требуется", last)
                or (split and re.search(r"образовани|стаж|опыт|сертификат", first))
            ):
                yield left
                start = delim.end()
        yield sentence[start:]


def extract_local(parts: list[Snippet]) -> Extraction:
    found: list[Finding] = []
    for part in parts:
        for clause in clauses(part.text):
            quote = clause.strip()[:900]
            if not quote:
                continue
            text = norm(quote)

            def add(name: str, action: str, obj: str, category: str) -> None:
                if len(found) < 100:
                    found.append(
                        Finding.model_validate(
                            {
                                "name": name,
                                "action": action,
                                "object": obj,
                                "category": category,
                                "requirement_type": "preferred"
                                if re.search(
                                    "желательн|плюсом|preferred|преимуществ", text
                                )
                                else "required",
                                "evidence": Citation(fragment_id=part.id, quote=quote),
                            }
                        )
                    )

            if part.role in ("experience", "qualification"):
                add(quote[:160], part.role, text[:120], part.role)
                continue
            if re.search(r"сертификат|сертификаци|допуск\b|certificate", text):
                add(quote[:160], "hold", text[:120], "certificate")
                continue
            if re.search(r"\d+\s*(?:лет|год\w*|years?)|стаж", text):
                add(quote[:160], "experience", text[:120], "experience")
                continue
            if re.search("образовани|диплом|degree", text):
                add(quote[:160], "degree", text[:120], "qualification")
                continue
            if re.search(r"коммуникаб|работ\w* в команд\w*|teamwork|team work", text):
                add(
                    "Работа в команде" if "коммуникаб" not in text else "Коммуникация",
                    "communicate",
                    "communication" if "коммуникаб" in text else "teamwork",
                    "soft",
                )
            objects = [
                obj for obj, pattern in OBJECTS.items() if re.search(pattern, text)
            ]
            actions = [
                k
                for k, (_, pattern) in ACTIONS.items()
                if re.search(r"\b(?:" + pattern + r")", text)
            ]
            if part.role == "title" or re.search(
                r"не требуется|не требуется знание|не требуются|не нужно", text
            ):
                actions = []
            if "know" in actions and re.search(r"знать|знание|теори", text):
                actions = ["know"]
            if not actions:
                actions = ["mention"]
            for obj in objects:
                for action in actions:
                    add(
                        obj if action == "mention" else ACTIONS[action][0] + " " + obj,
                        action,
                        obj,
                        "tool" if action == "mention" else "hard",
                    )
    return Extraction(skills=found)
