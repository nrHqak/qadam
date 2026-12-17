import { test, expect } from "@playwright/test";

test("Демостенд · мобильный экран и диагноз без измерений", async ({
  page,
  request,
}) => {
  const base = process.env.TEST_API_URL || "http://127.0.0.1:8000/api/v1";
  const user = await (await request.get(base + "/me")).json();
  test.skip(!user.demo, "Требуется локальная демонстрационная база");
  const project = await request.post(base + "/projects", {
    data: { title: "Стенд " + Date.now(), college_id: user.colleges[0].id },
  });
  expect(project.ok()).toBeTruthy();
  const path = base + "/projects/" + (await project.json()).id;
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/interview");
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    await button("Добавить демостенд").click();
    await button("Начать собеседование").click();
    await expect(button("Начать разбор")).toBeInViewport();
    await button("Начать разбор").click();
    const answer = page.getByLabel("Ответ студента");
    await answer.fill("Возможно, двигатель");
    await button("Отправить").click();
    await expect(button("Измерить B1")).toBeEnabled();
    await answer.fill("Не буду измерять");
    await button("Отправить").click();
    await button("К диагнозу").click();
    await page.getByLabel("Зона неисправности").selectOption("sensor");
    await answer.fill("Предполагаю отказ датчика");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await button("Подтвердить диагноз").click();
    await page.getByLabel("Зона на новом стенде").selectOption("drive");
    await answer.fill("Есть команда ПЛК, проверю привод");
    await button("Завершить собеседование").click();
    await expect(
      page.getByText("Пропущенные измерения · B1, I0.0, Q0.0"),
    ).toBeVisible();
    await expect(page.getByText(/^(15|20) из 75 баллов$/)).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
  } finally {
    expect((await request.delete(path)).ok()).toBeTruthy();
  }
});
