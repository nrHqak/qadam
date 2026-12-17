import { test, expect } from "@playwright/test";

test("Подтверждённый дефицит → оптимизация → утверждение, DOCX и диагностика конвейера", async ({
  page,
  request,
}) => {
  const base = process.env.TEST_API_URL || "http://127.0.0.1:8000/api/v1";
  const user = await (await request.get(base + "/me")).json();
  test.skip(!user.demo, "Требуется локальная демонстрационная база");
  const name = "Согласование " + Date.now();
  const project = await request.post(base + "/projects", {
    data: { title: name, college_id: user.colleges[0].id },
  });
  expect(project.ok()).toBeTruthy();
  const path = base + "/projects/" + (await project.json()).id;
  page.setDefaultTimeout(6500);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const tab = (name: string | RegExp) => page.getByRole("tab", { name });
  const shot = async (file: string) => {
    if (process.env.SCREEN_DIR)
      await page.screenshot({
        path: process.env.SCREEN_DIR + "/" + file + ".png",
        fullPage: true,
      });
  };
  try {
    const job = await request.post(path + "/vacancies", {
      data: {
        title: "Техник по автоматизации",
        employer: "Учебный пример",
        region: "Атырауская область",
        raw_text: "Диагностика ПЛК. Подключение ПЛК.",
      },
    });
    expect(job.ok()).toBeTruthy();
    const raw = [
      "Программа: Промышленная автоматизация",
      "Квалификация: Техник",
      "Всего часов: 72",
      "Модуль 1: Контроллеры (72 часа)",
      "Теория: 52",
      "Практика: 16",
      "Аттестация: 4",
      "РО 1.1: Подключение ПЛК",
    ].join("\n");
    const batch = await (
      await request.post(path + "/documents", {
        multipart: {
          file: {
            name: "example.txt",
            mimeType: "text/plain",
            buffer: Buffer.from(raw),
          },
        },
      })
    ).json();
    const saved = await request.post(
      path + "/imports/" + batch.id + "/confirm",
      { data: { program: batch.payload.program } },
    );
    expect(saved.ok()).toBeTruthy();
    const modules =
      path +
      "/programs/" +
      (await saved.json()).payload.program_id +
      "/modules";
    const before = await (await request.get(modules)).json();
    await page.goto("/analysis");
    const select = page.getByLabel("Выбрать проект");
    await expect(select).toBeVisible();
    if (!(await select.textContent())?.includes(name)) {
      await select.click();
      await page.getByRole("menuitem", { name }).click();
    }
    await button("Настроить анализ").click();
    await page.getByLabel(/Проверил комплект/).check();
    await button("Запустить анализ").click();
    await button("Диагностика ПЛК").first().click({ timeout: 18000 });
    await button("Подтвердить").click();
    await expect(
      page.getByText("Решение сохранено", { exact: false }),
    ).toBeVisible();
    await page.locator('aside a[href="/curriculum"]').click();
    await button("Подготовить изменение").click();
    await button("Сформировать черновик").click();
    await tab("Редактировать").click();
    await page.getByLabel("Изменение соответствует").check();
    await page.getByLabel("Проверил доступность").check();
    const criteria = page.getByRole("textbox", {
      name: "Критерии оценивания",
      exact: true,
    });
    const original = await criteria.inputValue();
    await criteria.fill("В протоколе указано время.");
    await expect(page.getByText("62,5%", { exact: true })).toBeVisible();
    await criteria.fill(original);
    await expect(page.getByText("75%", { exact: true })).toBeVisible();
    await tab("Часы").click();
    await page.getByLabel("Доступная практика", { exact: true }).fill("16");
    for (const [i, hours] of [52, 12, 4].entries()) {
      await page
        .getByLabel("Минимум " + (i + 1), { exact: true })
        .fill(String(hours));
      await page
        .getByLabel("Максимальное сокращение " + (i + 1), { exact: true })
        .fill(i === 1 ? "4" : "0");
      if (i !== 1) await page.getByLabel("Защищённая " + (i + 1)).check();
    }
    await button("Подобрать распределение").click();
    await expect(page.getByLabel("Стало 2")).toHaveValue("12");
    await expect(
      page.getByText("Для согласования осталось", { exact: false }),
    ).toHaveCount(0);
    await shot("hours");
    await button("Сохранить черновик").click();
    await button("На согласование").click();
    await expect(button("Утвердить")).toBeVisible();
    expect(await (await request.get(modules)).json()).toEqual(before);
    await button("Утвердить").click();
    await button("Утвердить версию").click();
    await expect(page.getByText(/Утверждено ·/)).toBeVisible();
    await shot("approved");
    const downloading = page.waitForEvent("download");
    await button("Экспорт DOCX").click();
    const file = await downloading;
    expect(file.suggestedFilename()).toContain("Qadam-v2");
    if (process.env.SCREEN_DIR)
      await file.saveAs(process.env.SCREEN_DIR + "/curriculum.docx");
    expect(
      (await (await request.get(modules)).json()).modules[0].outcomes,
    ).toHaveLength(2);
    await page.setViewportSize({ width: 390, height: 844 });
    await shot("proposal-mobile");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await button("Все предложения").click();
    await tab(/Версии · 2/).click();
    await page.getByRole("button", { name: "Содержание" }).first().click();
    await expect(page.getByRole("dialog")).toContainText(
      "Практических заданий в контракте · 1",
    );
    await page.getByRole("link", { name: "Создать собеседование" }).click();
    await button("Создать для себя").click();
    await button("Начать собеседование").click();
    await expect(
      page.getByText("Локальный режим", { exact: true }),
    ).toBeVisible();
    await shot("lab-mobile");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await page.setViewportSize({ width: 1440, height: 1024 });
    await button("Начать разбор").click();
    const answer = page.getByLabel("Ответ студента");
    await answer.fill("Возможно, неисправен датчик.");
    await button("Отправить").click();
    await button("Осмотреть Датчик B1").click();
    await button("Подсказка 1").click();
    await button("Монитор ПЛК").click();
    await button("Измерить B1").click();
    await button("Измерить I0.0").click();
    await button("Измерить Q0.0").click();
    await button("B1 ↔ I0.0").click();
    await expect(page.getByText("Журнал наблюдений · 6")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Журнал наблюдений · 6")).toBeVisible();
    await shot("lab");
    const log = await page.locator("label[id^=event-]").allTextContents();
    const zone = log.some((x) => x.includes("B1 = 0"))
      ? "sensor"
      : log.some((x) => x.includes("I0.0 = 0"))
        ? "link"
        : "drive";
    await answer.fill("Сравниваю сигналы на входе и выходе.");
    await button("К диагнозу").click();
    await page.getByLabel("Зона неисправности").selectOption(zone);
    for (const n of [3, 4, 5])
      await page.getByLabel("Прикрепить наблюдение " + n).check();
    await answer.fill(
      "Сопоставил три показания с активным START и неподвижной лентой.",
    );
    await button("Подтвердить диагноз").click();
    const extra = await page.getByText(/Другой стенд/).innerText();
    await page
      .getByLabel("Зона на новом стенде")
      .selectOption(
        extra.includes("B1 = 0")
          ? "sensor"
          : extra.includes("I0.0 = 0")
            ? "link"
            : "drive",
      );
    await answer.fill(
      "Проверю участок, где сигнал перестал соответствовать условию запуска.",
    );
    await button("Завершить собеседование").click();
    await expect(page.getByText("75 из 75 баллов")).toBeVisible();
    await expect(page.getByText("Предварительный результат")).toBeVisible();
    await shot("lab-results");
    await page.locator('a[href^="#event-"]').first().click();
    await expect(page.locator("label:target")).toBeVisible();
    await button("Повторить задание").click();
    await expect(button("Начать разбор")).toBeVisible();
    await button("Все собеседования").click();
    await expect(button("Продолжить")).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    expect((await request.delete(path)).ok()).toBeTruthy();
  }
});
