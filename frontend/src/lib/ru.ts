export const locale = "ru-RU";
export const pages = {
  dashboard: "Обзор проекта",
  market: "Рынок труда",
  programs: "Образовательные программы",
  analysis: "Анализ компетенций",
  curriculum: "Учебные модули",
  interview: "AI-собеседование",
  reports: "Отчёты",
  settings: "Настройки",
};
export type Page = keyof typeof pages;
export const purpose = {
  analysis:
    "Здесь появится сравнение компетенций из вакансий с результатами обучения по выбранной программе.",
  curriculum:
    "Здесь можно будет просматривать версии учебного плана и изменения в модулях.",
  interview:
    "Здесь студенты смогут проходить практические собеседования по компетенциям проекта.",
  reports:
    "Здесь будут собраны отчёты по проекту и результаты оценки практических навыков.",
};
export const experience = {
  none: "Без опыта",
  junior: "1–3 года",
  middle: "3–6 лет",
  senior: "Более 6 лет",
};
export const roles = {
  admin: "Администратор",
  editor: "Редактор",
  viewer: "Наблюдатель",
};
export const date = (value: string | Date) =>
  new Date(value)
    .toLocaleDateString(locale, {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Atyrau",
    })
    .replace(" г.", "");
