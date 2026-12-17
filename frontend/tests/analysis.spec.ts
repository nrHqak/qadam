import { test, expect } from "@playwright/test";
test("Анализ, цитаты, решение методиста и пересчёт", async ({
  page,
  request,
}) => {
  const base = process.env.TEST_API_URL || "http://127.0.0.1:8000/api/v1";
  const user = await (await request.get(base + "/me")).json();
  test.skip(!user.demo, "Используется локальный demo API");
  const name = "Проверка навыков " + Date.now();
  const project = await request.post(base + "/projects", {
    data: { title: name, college_id: user.colleges[0].id },
  });
  expect(project.ok()).toBeTruthy();
  const path = base + "/projects/" + (await project.json()).id;
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    const job = await request.post(path + "/vacancies", {
      data: {
        title: "Техник КИПиА",
        employer: "Учебный пример",
        region: "Атырауская область",
        raw_text:
          "Диагностика ПЛК. Программирование PLC. Обслуживание ПЛК. Подключение ПЛК.",
      },
    });
    expect(job.ok()).toBeTruthy();
    const raw = [
      "Программа: Практикум",
      "Модуль 1: Контроллеры",
      "РО 1.1: Диагностика PLC",
      "Практическое задание: Диагностировать ПЛК",
      "Критерии оценивания: Выполнена диагностика ПЛК",
      "Модуль 2: Монтаж",
      "РО 2.1: Подключение ПЛК",
    ].join("\n");
    const b = await (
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
    const saved = await request.post(path + "/imports/" + b.id + "/confirm", {
      data: { program: b.payload.program },
    });
    expect(saved.ok()).toBeTruthy();
    await page.goto("/analysis");
    const select = page.getByLabel("Выбрать проект");
    await expect(select).toBeVisible();
    if (!(await select.textContent())?.includes(name)) {
      await select.click();
      await page.getByRole("menuitem", { name }).click();
    }
    await page.getByRole("button", { name: "Настроить анализ" }).click();
    await page.getByLabel(/Проверил комплект/).check();
    await page.getByRole("button", { name: "Запустить анализ" }).click();
    await expect(
      page.getByRole("heading", { name: "Матрица компетенций" }),
    ).toBeVisible({ timeout: 20000 });
    await expect(page.getByText("37,5%", { exact: true })).toBeVisible();
    await expect(page.locator(".recharts-bar-rectangle").first()).toBeVisible();
    if (process.env.SCREEN_DIR)
      await page.screenshot({
        path: process.env.SCREEN_DIR + "/analysis.png",
        fullPage: true,
      });
    await page
      .getByRole("button", { name: "Диагностика ПЛК", exact: true })
      .first()
      .click();
    const dialog = page.getByRole("complementary", { name: "Доказательства" });
    await expect(dialog).toContainText("Диагностировать ПЛК");
    if (process.env.SCREEN_DIR)
      await page.screenshot({ path: process.env.SCREEN_DIR + "/evidence.png" });
    await dialog.getByLabel("Уровень покрытия").selectOption("0.5");
    await dialog.getByLabel("Комментарий").fill("Проверено");
    await dialog.getByRole("button", { name: "Подтвердить" }).click();
    await expect(dialog.getByRole("status")).toContainText("Решение сохранено");
    await expect(page.getByText("25%", { exact: true }).first()).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    if (process.env.SCREEN_DIR)
      await page.screenshot({
        path: process.env.SCREEN_DIR + "/analysis-mobile.png",
        fullPage: true,
      });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    expect(errors).toEqual([]);
  } finally {
    expect((await request.delete(path)).ok()).toBeTruthy();
  }
});
