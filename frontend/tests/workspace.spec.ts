import { test, expect } from "@playwright/test";
test("Лендинг ведёт в платформу", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.locator("h1")).toHaveText(
    "От требований рынка до навыков, которые можно доказать",
  );
  await page.getByRole("tab", { name: /Дефицит навыка/ }).click();
  await expect(page.getByRole("tabpanel")).toContainText("Матрица компетенций");
  await page.getByRole("button", { name: "Измерить B1" }).click();
  await page.getByRole("button", { name: "Измерить I0.0" }).click();
  await page
    .getByRole("button", { name: "Передача сигнала или вход ПЛК" })
    .click();
  await expect(page.locator(".verdict")).toContainText("Верно");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page.getByRole("link", { name: "Открыть платформу" }).first().click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(errors).toEqual([]);
});
test("Навигация и адаптивность", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/dashboard");
  await expect(page.getByText("Деморежим")).toBeVisible();
  await expect(page.locator(".stages")).toBeVisible();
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
  await expect(page.locator(".stages")).toBeVisible();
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
  await expect(page.getByText("Деморежим")).toBeVisible();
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
  await expect(
    page.getByRole("complementary", { name: "Карточка вакансии" }),
  ).toBeVisible();
  await click("Редактировать");
  await page.getByLabel("Название").fill("Проверено");
  await click("Сохранить");
  await click("Проверено");
  await click("Редактировать");
  await remove();
  await page.locator('aside a[href="/programs"]').click();
  await click("Добавить программу");
  await page.getByLabel("Код программы").fill("987");
  await create("Практика");
  await page
    .locator(".tree button")
    .filter({ hasText: "Практика" })
    .filter({ hasText: "987" })
    .click();
  await click("Изменить сведения");
  await remove();
  await page.locator('aside a[href="/settings"]').click();
  await page.locator("button.line").filter({ hasText: name }).click();
  await remove();
  await expect(page.locator("header")).not.toContainText(name);
});
