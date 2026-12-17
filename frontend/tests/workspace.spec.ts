import { test, expect } from "@playwright/test";
test("Навигация и адаптивность", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.getByText("Демо-данные")).toBeVisible();
  await expect(page.locator(".recharts-area-curve")).toBeVisible();
  if (process.env.SCREEN_DIR)
    await page.screenshot({
      path: process.env.SCREEN_DIR + "/desktop.png",
      fullPage: true,
    });
  await page.getByLabel("Период").selectOption("7");
  for (const key of [
    "market",
    "programs",
    "analysis",
    "curriculum",
    "interview",
    "reports",
    "settings",
    "dashboard",
  ]) {
    await page
      .locator('aside a[href="/' + key + '"]')
      .last()
      .click();
    await expect(page).toHaveURL(new RegExp("/" + key + "$"));
    await expect(page.locator("h1")).toBeVisible();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".recharts-area-curve")).toBeVisible();
  if (process.env.SCREEN_DIR)
    await page.screenshot({
      path: process.env.SCREEN_DIR + "/mobile.png",
      fullPage: true,
    });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page.getByRole("button", { name: "Меню", exact: true }).click();
  await page.getByRole("dialog").getByText("Рынок труда").click();
  await expect(page.getByRole("searchbox")).toBeVisible();
  expect(errors).toEqual([]);
});
test("CRUD через интерфейс", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByText("Демо-данные")).toBeVisible();
  const name = "Тест " + Date.now();
  const click = async (label: string) =>
    page.getByRole("button", { name: label, exact: true }).click();
  const create = async (title: string) => {
    await page.getByLabel("Название").fill(title);
    await click("Создать");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  const remove = async () => {
    await click("Удалить запись");
    await click("Удалить");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  await click("Добавить");
  await page.getByRole("menuitem", { name: "Проект", exact: true }).click();
  await create(name);
  await expect(page.locator("header")).toContainText(name);
  await page.locator('aside a[href="/market"]').click();
  await click("Добавить вакансию");
  await page.getByLabel("Работодатель").fill("Демо");
  await page.getByLabel("Город").fill("Атырау");
  await create("Тестовая вакансия");
  await click("Тестовая вакансия");
  await page.getByLabel("Название").fill("Проверено");
  await click("Сохранить");
  await click("Проверено");
  await remove();
  await page.locator('aside a[href="/programs"]').click();
  await click("Добавить программу");
  await page.getByLabel("Код программы").fill("987");
  await create("Практика");
  await page.locator("button.line").filter({ hasText: "Практика" }).click();
  await remove();
  await page.locator('aside a[href="/settings"]').click();
  await page.locator("button.line").filter({ hasText: name }).click();
  await remove();
  await expect(page.locator("header")).not.toContainText(name);
});
