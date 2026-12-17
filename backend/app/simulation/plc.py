"""Static training circuit. Catalog is private. Only the selected observation leaves this module."""

import secrets
from typing import Literal

from fastapi import HTTPException

from app.ai.contracts import Strict
from app.imports.jobs import Row

KEY: Literal["plc_conveyor_diagnostics"] = "plc_conveyor_diagnostics"
Zone = Literal["sensor", "link", "drive"]
POINTS = ("B1", "I0.0", "Q0.0")
ZONES = {
    "sensor": "Формирование сигнала B1",
    "link": "Передача сигнала или приём на входе ПЛК",
    "drive": "Исполнительный участок после Q0.0",
}
DETAILS = {
    "sensor": "При наличии объекта B1 не формирует активный сигнал. Точный дефект датчика модель не определяет.",
    "link": "Выход B1 активен, но I0.0 неактивен. Чтобы различить линию связи и входной канал, нужны дополнительные измерения.",
    "drive": "Команда Q0.0 активна, но двигатель не вращается. Для поиска конкретного дефекта исполнительного участка нужны дополнительные проверки.",
}
INSPECT = {
    "B1": "Объект перед чувствительной поверхностью датчика B1. Сигнал проверяется прибором.",
    "I0.0": "I0.0 принимает дискретный сигнал от B1.",
    "Q0.0": "Q0.0 передаёт команду на исполнительный участок.",
    "PLC": "Контроллер в режиме RUN. Откройте монитор и запросите состояния каналов отдельно.",
    "M1": "Двигатель M1 не вращается.",
    "BELT": "Лента неподвижна. Объект находится перед датчиком.",
    "START": "Команда START активна и удерживается.",
}


class Scenario(Strict):
    sensor: bool
    link: bool
    actuator: bool


class Catalog(Strict):
    components: list[str]
    scenarios: dict[Zone, Scenario]


def choose(catalog: Catalog, previous: str | None) -> str:
    return secrets.choice([key for key in catalog.scenarios if key != previous])


def signals(case: Scenario, start: bool = True) -> dict[str, int]:
    sensor = case.sensor
    incoming = sensor and case.link
    output = start and incoming
    motor = output and case.actuator
    return {
        "START": int(start),
        "B1": int(sensor),
        "I0.0": int(incoming),
        "Q0.0": int(output),
        "M1": int(motor),
    }


def observe(
    catalog: Catalog, fault: Zone, action: str, component: str, opened: dict[str, int]
) -> Row:
    if component not in catalog.components:
        raise HTTPException(422, "Компонент недоступен")
    if action == "inspect":
        return {"text": INSPECT[component]}
    if action == "start" and component == "START":
        return {"text": "START = 1. Конвейер остаётся неподвижным.", "value": 1}
    if action == "monitor" and component == "PLC":
        return {"text": "Монитор ПЛК открыт. Выберите канал I0.0 или Q0.0."}
    if action == "measure" and component in POINTS:
        value = signals(catalog.scenarios[fault])[component]
        return {
            "value": value,
            "text": f"{component} = {value} · " + ("активен" if value else "неактивен"),
        }
    if action == "compare" and component in ("I0.0", "Q0.0"):
        other = "B1" if component == "I0.0" else "I0.0"
        if component not in opened or other not in opened:
            raise HTTPException(409, "Сначала измерьте обе точки")
        equal = opened[component] == opened[other]
        return {
            "text": f"{other} и {component} — "
            + ("значения совпадают" if equal else "значения различаются")
        }
    raise HTTPException(422, "Такое действие недоступно для этого компонента")


def transfer(zone: str) -> tuple[str, str]:
    # Independent counterfactual selected by the student's own answer.
    scenario = {"sensor": "drive", "link": "sensor", "drive": "link"}[zone]
    data = signals(
        Scenario(
            sensor=scenario != "sensor",
            link=scenario != "link",
            actuator=scenario != "drive",
        )
    )
    readings = ", ".join(f"{point} = {data[point]}" for point in POINTS)
    return (
        f"Другой стенд. Объект перед датчиком, START = 1, {readings}, лента стоит. Какую зону вы проверите и почему?",
        scenario,
    )
