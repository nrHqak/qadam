import { test, expect } from "@playwright/test";
test("Импорт источников и подтверждение программы", async ({
  page,
  request,
}) => {
  page.setDefaultTimeout(5200);
  const root = process.env.TEST_API_URL || "http://127.0.0.1:8000/api/v1";
  const me = await (await request.get(root + "/me")).json();
  expect(me.demo).toBe(true);
  const title = "Импорт " + Date.now();
  const p = await (
    await request.post(root + "/projects", {
      data: { college_id: me.colleges[0].id, title },
    })
  ).json();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  const upload = async (file: string) => {
    await page.locator("input[type=file]").setInputFiles("../data/" + file);
    await button("Предпросмотр");
  };
  async function screen(name: string) {
    if (process.env.SCREEN_DIR)
      await page.screenshot({
        path: process.env.SCREEN_DIR + "/" + name + ".png",
      });
  }
  try {
    await page.goto("/market");
    await expect(page.locator("header")).toContainText(title);
    await button("Импорт вакансий");
    await upload("vacancies-real.json");
    await expect(page.locator(".result")).toHaveCount(7);
    await screen("jobs");
    await button("Подтвердить импорт");
    await expect(page.getByText("Завершён")).toBeVisible();
    await button("Закрыть");
    await expect(page.locator(".job")).toHaveCount(7);
    await page
      .getByRole("combobox", { name: "Регион" })
      .selectOption("Атырауская область");
    await expect(page.locator(".job")).toHaveCount(6);
    await screen("market");
    await page.locator(".job").first().click();
    await expect(page.getByText("Первоисточник ↗")).toBeVisible();
    await button("Закрыть");
    await button("Импорт вакансий");
    await upload("vacancies-real.json");
    await expect(page.locator(".tag.duplicate")).toHaveCount(7);
    await button("Закрыть");
    await page.locator('aside a[href="/programs"]').click();
    await button("Загрузить документ");
    await upload("program-example.txt");
    await expect(page.getByLabel("Название модуля")).toHaveCount(2);
    await screen("review");
    await page.getByLabel("Название модуля").first().fill("Приборы");
    await button("Подтвердить импорт");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await button("Структура");
    await expect(page.getByLabel("Название модуля").first()).toHaveValue(
      "Приборы",
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await screen("phone");
    await page.getByLabel("Практические задания").first().fill("Собрать схему");
    await button("Сохранить структуру");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const data = await (
      await request.get(root + "/projects/" + p.id + "/analysis-input")
    ).json();
    expect(
      data.outcomes.some(
        (o: { practical_tasks: string }) =>
          o.practical_tasks === "Собрать схему",
      ),
    ).toBeTruthy();
  } finally {
    if (p.id)
      expect((await request.delete(root + "/projects/" + p.id)).status()).toBe(
        204,
      );
  }
});
