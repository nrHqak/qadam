import re

from app.ai.client import AIClient, ProviderError
from app.ai.prompts import INTERVIEW
from app.imports.jobs import Row
from app.simulation.plc import POINTS, transfer

from .contracts import Config, Question


def visible(events: list[Row]) -> dict[str, int]:
    return {
        e["component"]: e["result"]["value"] for e in events if e["action"] == "measure"
    }


def prompt(
    ctx: Config, phase: str, events: list[Row], messages: list[Row], level: int = 0
) -> Question:
    values = visible(events)
    missing = [p for p in POINTS if p not in values]
    latest = {e["component"]: e["id"] for e in events if e["action"] == "measure"}
    refs = list(latest.values()) if phase not in ("transfer", "introduction") else []
    answers = [m for m in messages if m["sender"] == "student"]
    suggested: list[str] = []
    kind = "hint" if level else phase
    if not ctx.template:
        text = {
            "introduction": f"Разберём задание «{ctx.title}» в чате. Готовы начать?",
            "hypothesis": "Какую исходную гипотезу вы проверили бы первой?",
            "investigation": "Какие наблюдения подтвердят вашу гипотезу?",
            "follow_up": "Какой результат проверки заставит вас изменить решение?",
            "diagnosis": "Какой вывод вы сделаете и чем его обоснуете?",
            "transfer": "Как изменится ваш план, если основной инструмент недоступен?",
        }[phase]
        if level:
            text = [
                "С чего начинается проверка исходных условий?",
                "Какой параметр вы сопоставите с ожидаемым значением?",
                "Опишите действие, ожидаемое наблюдение и альтернативное объяснение. Что позволит различить причины?",
            ][level - 1]
    elif phase == "introduction":
        context = f"Задание модуля «{ctx.module}». " if ctx.module else ""
        text = (
            context
            + "Объект перед B1, команда START удерживается, конвейер не запускается. Готовы исследовать стенд?"
        )
    elif phase == "hypothesis" and not level:
        text = "Какова ваша первая гипотеза об остановке конвейера?"
    elif phase == "transfer":
        text = transfer(answers[-1]["zone"])[0]
    elif level:
        if level == 1:
            text = "По какой цепочке команда проходит от датчика к двигателю?"
        elif level == 2:
            suggested = missing[:1]
            text = (
                f"Что покажет проверка точки {missing[0]}?"
                if missing
                else "Какие соседние точки стоит сопоставить?"
            )
        elif "B1" in values and "I0.0" in values:
            text = (
                "Значения B1 и I0.0 различаются. Между точками сигнал должен сохраняться. Как отделить наблюдаемое расхождение от предположения о детали?"
                if values["B1"] != values["I0.0"]
                else "Значения B1 и I0.0 совпадают. Как с учётом START сопоставить их с командой Q0.0 и движением?"
            )
        else:
            suggested = missing[:1]
            text = "При наличии объекта ожидается активный B1. На входе ПЛК должно быть то же значение. Как проверить обе точки и зафиксировать расхождение?"
    elif phase == "diagnosis":
        text = (
            "Какой участок вы локализовали и какие наблюдения исключают альтернативы?"
        )
    elif not values:
        text = "Какое измерение позволит проверить вашу гипотезу?"
    else:
        hypothesis = next(
            (m["text"].lower() for m in answers if m["phase"] == "hypothesis"), ""
        )
        if (
            values.get("B1") == 1
            and "I0.0" not in values
            and ("датчик" in hypothesis or "b1" in hypothesis)
        ):
            text = "Вы предположили проблему с датчиком, но B1 активен. Какое следующее измерение проверит эту гипотезу?"
        elif values.get("B1") == 1 and values.get("I0.0") == 0:
            text = "На B1 единица, а на I0.0 ноль. Как объяснить расхождение, не делая вывода о конкретной детали?"
        elif "Q0.0" in values and values["Q0.0"] == 1:
            text = "Q0.0 активен, но лента стоит. Какое звено остаётся проверить?"
        elif values.get("B1") == 0:
            text = "Объект находится перед B1, но выход неактивен. Как это соотносится с вашей гипотезой?"
        elif "I0.0" in values and "B1" in values:
            text = "Что должно происходить на выходе при этих показаниях и активной команде START?"
        else:
            last = next(e for e in reversed(events) if e["action"] == "measure")
            text = f"Вы получили {last['result']['text']}. С каким соседним сигналом сравните результат?"
    if not level and phase == "follow_up":
        if events and events[-1]["action"] == "compare":
            comparison = events[-1]
            refs.append(comparison["id"])
            text = (
                comparison["result"]["text"]
                + ". Как это сравнение ограничивает круг возможных причин?"
            )
        if messages[-1]["sender"] == "student" and messages[-1]["phase"] == "follow_up":
            text = (
                "Каких данных пока не хватает для исключения другой причины?"
                if len(answers) % 2
                else "Как вы обоснуете вывод, опираясь только на наблюдаемые факты?"
            )
            for point, value in values.items():
                if re.search(
                    rf"\b{re.escape(point)}\s*=\s*{1 - value}\b",
                    messages[-1]["text"],
                    re.IGNORECASE,
                ):
                    text = f"В журнале зафиксировано {point} = {value}. Как вы объясните отличие от вашего ответа?"
                    refs = [latest[point]]
                    break
        if messages[-1].get("message") == text and events:
            text = (
                "Какой ещё факт нужен для проверки вывода?"
                if not missing
                else f"Какой результат вы ожидаете на {missing[0]} и почему?"
            )
    if ctx.level == "advanced" and not level and phase == "hypothesis":
        text = "Какие две гипотезы вы можете различить одной проверкой?"
    if (
        phase == "diagnosis"
        and not level
        and any(m.get("hint_level") for m in messages)
    ):
        text = (
            "Как вы самостоятельно обоснуете итоговый вывод и исключите другую причину?"
        )
    return Question(
        message=text,
        phase=phase,
        question_type=kind,
        hint_level=level,
        referenced_event_ids=refs,
        suggested_actions=suggested,
    )


def ask(
    client: AIClient,
    ctx: Config,
    phase: str,
    events: list[Row],
    messages: list[Row],
    level: int = 0,
) -> Row:
    primary = prompt(ctx, phase, events, messages, level)
    chosen = primary
    mode = "local"
    if (
        client.provider in ("openai", "compatible")
        and phase in ("investigation", "follow_up", "diagnosis")
        and not level
    ):
        alternate = primary.model_copy(
            update={
                "message": "Какие факты противоречат вашей первой гипотезе?"
                if events
                else "Как вы отличите вашу гипотезу от альтернативной причины?"
            }
        )
        options = [primary.model_dump(), alternate.model_dump()]
        payload = {
            "context": ctx.model_dump(mode="json"),
            "phase": phase,
            "observations": events[-30:],
            "readings": visible(events),
            "history": messages[-16:],
            "tools": ["inspect", "monitor", "compare", "start", *POINTS]
            if ctx.template
            else [],
            "options": options,
        }
        try:
            response = client.call(
                "interviewer-v1", INTERVIEW, payload, Question, lambda: primary
            )
            if response.model_dump() in options:
                chosen = response
                mode = "llm"
        except ProviderError:
            pass
    return {**chosen.model_dump(), "mode": mode}
