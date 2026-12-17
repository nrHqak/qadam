from io import BytesIO
from typing import Any

from docx import Document
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

from app.models import Change, Version

from .contracts import NAMES, TYPES, Categories, Proposal


def element(tag: str, **attrs: str) -> Any:
    obj = OxmlElement("w:" + tag)
    for k, v in attrs.items():
        obj.set(qn("w:" + k), v)
    return obj


class DocumentExportService:
    @staticmethod
    def render(change: Change, base: Version, final: Version | None) -> bytes:
        p = Proposal.model_validate(change.proposal)
        c = p.content
        b = change.basis
        sim = change.simulation
        doc = Document()
        section = doc.sections[0]
        section.left_margin = section.right_margin = section.top_margin = (
            section.bottom_margin
        ) = Inches(1)
        for name, size in [("Normal", 12), ("Heading 1", 15), ("Title", 18)]:
            style = doc.styles[name]
            style.font.name = "Times New Roman"
            style.font.size = Pt(size)
            style.font.color.rgb = RGBColor(0, 0, 0)
            for fonts in style.element.xpath("./w:rPr/w:rFonts"):
                for attr in list(fonts.attrib):
                    if "theme" in attr.lower():
                        del fonts.attrib[attr]
            for border in style.element.xpath("./w:pPr/w:pBdr/w:bottom"):
                border.set(qn("w:val"), "nil")
            style.paragraph_format.line_spacing = 1.1
            style.paragraph_format.space_after = Pt(6)
        verdict = (
            f"Утверждено, версия {final.number}"
            if final
            else f"ЧЕРНОВИК, редакция {change.revision}"
        )
        section.header.paragraphs[0].add_run("Qadam    " + verdict).bold = True
        footer = section.footer.paragraphs[0]
        footer.alignment = 1
        footer._p.append(element("fldSimple", instr="PAGE"))
        date = (final.created_at if final else change.updated_at).strftime("%d.%m.%Y")
        doc.add_heading("Изменение образовательной программы", 0)
        doc.add_paragraph(f"{verdict} от {date}. Исходная версия {base.number}.")
        doc.add_paragraph(b["program_title"]).runs[0].bold = True
        doc.add_paragraph(f"Модуль «{b['module_title']}». {TYPES[p.kind]} — {c.topic}.")
        if p.qualification:
            doc.add_paragraph("Квалификация — " + p.qualification)
        doc.add_heading("Основание для изменения", 1)
        gap_score = f"{100 * b['gap']:.1f}".replace(".", ",")
        doc.add_paragraph(
            f"Компетенция «{b['name']}». Вакансий с требованием — {b['count']} из {b['sample']}. Подтверждённое покрытие {b['coverage']:.0%}. Приоритет дефицита {gap_score} из 100."
        )
        doc.add_paragraph(c.rationale)
        doc.add_paragraph(
            f"Прогноз документального покрытия навыка {sim['level']:.0%}. Фактические умения студентов не оценивались."
        )
        if b["demo"]:
            doc.add_paragraph("В расчёте использованы демонстрационные вакансии.")
        doc.add_heading("Распределение часов", 1)
        rows = [("Тема", "Было, ч", "Стало, ч")]
        rows.extend(
            (
                t.title
                if t.title == NAMES[t.category]
                else t.title + " (" + NAMES[t.category].lower() + ")",
                str(t.before),
                str(t.after),
            )
            for t in p.topics
        )
        rows.extend(
            (
                c.topic + " (" + NAMES[k].lower() + ")",
                "0",
                str(sim["hours"]["added"][k]),
            )
            for k in Categories
            if sim["hours"]["added"][k]
        )
        rows.append(
            (
                "Всего",
                str(sum(sim["hours"]["before"].values())),
                str(sum(sim["hours"]["after"].values())),
            )
        )
        table = doc.add_table(rows=0, cols=3)
        table.autofit = False
        borders = element("tblBorders")
        for edge in ("top", "bottom", "left", "right", "insideH", "insideV"):
            borders.append(element(edge, val="single", sz="6", color="D9D9D9"))
        table._tbl.tblPr.append(borders)
        widths = [4.3, 1.1, 1.1]
        for column, width in zip(table.columns, widths, strict=True):
            column.width = Inches(width)
        for i, row in enumerate(rows):
            tr = table.add_row()
            if i == 0:
                tr._tr.get_or_add_trPr().append(element("tblHeader"))
            for j, cell_value in enumerate(row):
                cell = tr.cells[j]
                cell.width = Inches(widths[j])
                if i == 0:
                    cell._tc.get_or_add_tcPr().append(element("shd", fill="EBEFF2"))
                para = cell.paragraphs[0]
                para.paragraph_format.space_before = Pt(4)
                para.paragraph_format.keep_with_next = i == 0
                para.alignment = 2 if j else 0
                para.add_run(cell_value).bold = i in (0, len(rows) - 1)
        for message in sim["errors"]:
            doc.add_paragraph(message, style="List Bullet")
        if p.kind != "hours":
            doc.add_heading("Содержание модуля", 1)
            fields = sim["fields"]
            for label, value in [
                ("Результат обучения", fields.get("description")),
                ("План теории", c.theory if p.kind != "criteria" else None),
                (
                    "Практическое занятие",
                    c.practice_plan if fields.get("practical_tasks") else None,
                ),
                (
                    "Оборудование",
                    ", ".join(c.equipment) if fields.get("practical_tasks") else None,
                ),
                ("Задание", fields.get("practical_tasks")),
                ("Критерии оценивания", fields.get("assessment_criteria")),
            ]:
                if value:
                    line = doc.add_paragraph()
                    line.add_run(label + ". ").bold = True
                    line.add_run(value)
            if fields.get("practical_tasks"):
                for criterion in c.rubric:
                    doc.add_paragraph(
                        f"{criterion.label} — {criterion.points} из 100",
                        style="List Bullet",
                    )
        doc.add_heading("Источники и доказательства", 1)
        for i, m in enumerate(b["market"], 1):
            para = doc.add_paragraph()
            para.add_run(f"[{i}] {m['employer']}. ").bold = True
            url = m.get("source_url")
            if url and url.startswith(("https://", "http://")):
                link = element("hyperlink")
                link.set(
                    qn("r:id"), para.part.relate_to(url, RT.HYPERLINK, is_external=True)
                )
                run = element("r")
                text = element("t")
                text.text = m["title"]
                run.append(text)
                link.append(run)
                para._p.append(link)
            else:
                para.add_run(m["title"])
            for q in m["quotes"]:
                doc.add_paragraph(f"«{q['quote']}» ({q['location']})")
        for q in b["module_quotes"]:
            doc.add_paragraph(f"{b['module_title']}, {q['location']}. «{q['quote']}»")
        out = BytesIO()
        doc.save(out)
        return out.getvalue()
