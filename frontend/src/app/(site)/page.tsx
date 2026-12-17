import Link from "next/link";
import type { Metadata } from "next";
import { ArrowUpRight, Menu, Plus } from "lucide-react";
import { Logo } from "@/components/logo";
import { Workflow } from "@/components/landing/workflow";
import { HeatDemo, HoursDemo, LabDemo } from "@/components/landing/demos";
import "./landing.css";

export const metadata: Metadata = {
  title: { absolute: "Qadam — от требований рынка к проверяемым навыкам" },
};

const nav = [
  ["#features", "Возможности"],
  ["#how", "Как это работает"],
  ["#colleges", "Для колледжей"],
  ["#students", "Для студентов"],
] as const;

const faq = [
  {
    q: "Как анализируются вакансии?",
    a: [
      "В анализ попадают вакансии выбранного проекта с учётом фильтров: регион, период публикации, профессия, квалификация, опыт и источник. Дубликаты исключаются по источнику и внешнему ID, адресу карточки или хешу текста.",
      "Из исходного текста выделяются обязательные навыки, у каждого есть точная цитата. Желательные требования, сертификаты и опыт показываются отдельно и в спрос не входят. По умолчанию работает локальный словарь промышленной автоматизации, внешнюю языковую модель можно подключить отдельно.",
    ],
  },
  {
    q: "Как обновляется образовательная программа?",
    a: [
      "Методист выбирает подтверждённый дефицит и модуль, а Qadam готовит черновик: практическую работу, дополнение темы, новый результат обучения, критерии оценивания, перераспределение часов или отдельный модуль.",
      "Часы распределяются с учётом бюджета модуля, минимумов, допустимых сокращений и защищённых тем. Прогноз покрытия считается на той же выборке вакансий. До утверждения действующая программа не меняется.",
    ],
  },
  {
    q: "Кто утверждает изменения?",
    a: [
      "Черновик отправляет на согласование редактор проекта. Пользователь с правами редактора или администратора колледжа утверждает его, возвращает на доработку или отклоняет с комментарием.",
      "Каждое решение остаётся в истории. Утверждённая версия программы сохраняется вместе с прежней, изменения выгружаются в DOCX.",
    ],
  },
  {
    q: "Как проходит практическое собеседование?",
    a: [
      "Студент получает ситуацию на учебном стенде конвейера и формулирует гипотезу. Затем осматривает узлы, измеряет сигналы B1, I0.0 и Q0.0 и указывает участок отказа со ссылками на свои измерения. В конце разбирает новую ситуацию.",
      "Измерения, локализация и новая ситуация оцениваются по действиям, это 75 баллов. До 25 баллов за аргументацию ставит преподаватель. Стенд учебный и не подключается к физическому оборудованию.",
    ],
  },
  {
    q: "Какие компетенции поддерживаются?",
    a: [
      "Вакансии и программы можно загружать по любой специальности. Локальные правила извлечения настроены на промышленную автоматизацию и КИПиА, для других отраслей подключается внешний провайдер.",
      "Виртуальный стенд сейчас один: диагностика ПЛК на конвейере. Для остальных практических работ проводится текстовое собеседование, в нём оценивается аргументация.",
    ],
  },
];

export default function Landing() {
  return (
    <div className="site">
      <a href="#main" className="skip">
        К содержанию
      </a>
      <header className="site-nav">
        <div className="wrap">
          <Link href="/" aria-label="Qadam — на главную">
            <Logo />
          </Link>
          <nav className="links" aria-label="Разделы страницы">
            {nav.map(([href, label]) => (
              <a key={href} href={href}>
                {label}
              </a>
            ))}
          </nav>
          <div className="end">
            <Link className="signin" href="/dashboard">
              Войти
            </Link>
            <Link className="btn primary small" href="/dashboard">
              Открыть платформу
            </Link>
            <details className="menu">
              <summary aria-label="Меню">
                <Menu size={20} />
              </summary>
              <nav aria-label="Меню">
                {nav.map(([href, label]) => (
                  <a key={href} href={href}>
                    {label}
                  </a>
                ))}
                <Link href="/dashboard">Войти</Link>
                <Link href="/dashboard">Открыть платформу</Link>
              </nav>
            </details>
          </div>
        </div>
      </header>

      <main id="main">
        <section className="hero">
          <div className="wrap">
            <h1 className="display">
              От требований рынка до навыков, которые можно доказать
            </h1>
            <div className="hero-sub">
              <p className="lede">
                Qadam сопоставляет вакансии региона с образовательной программой
                колледжа, показывает, каких навыков не хватает, помогает
                обновить модули и проверяет навык на практическом собеседовании
                с виртуальным стендом.
              </p>
              <div className="hero-cta">
                <Link className="btn primary" href="/dashboard">
                  Открыть платформу
                </Link>
                <a className="btn quiet" href="#how">
                  Посмотреть, как работает Qadam
                </a>
              </div>
            </div>
          </div>
          <figure
            className="hero-stage"
            aria-label="Пример цепочки доказательств"
          >
            <div className="wrap">
              <figcaption>
                <span>
                  <b>Анализ компетенций · панель доказательств</b>
                </span>
                <span>Учебный пример из документации Qadam</span>
              </figcaption>
              <div className="tracebox">
                <svg
                  className="wire-svg"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  aria-hidden
                >
                  <path
                    pathLength={1}
                    d="M36 46 C 38 46, 38 50, 40 50"
                    vectorEffect="non-scaling-stroke"
                  />
                  <path
                    pathLength={1}
                    d="M60 50 C 62 50, 62 46, 64 46"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                <article className="tcard">
                  <header>
                    <span>Вакансия · Техник по автоматизации</span>
                    <span>Атырауская обл.</span>
                  </header>
                  <div className="in">
                    <p className="doc">
                      <span className="dim">Требования: </span>
                      <mark>Диагностика ПЛК.</mark> Подключение ПЛК.
                    </p>
                    <span className="text-xs text-slate-500">
                      Исходный текст · требования · цитата сверена
                    </span>
                  </div>
                </article>
                <article className="tcard skill">
                  <header>
                    <span>Компетенция</span>
                    <span className="tag bad">Критичный дефицит</span>
                  </header>
                  <div className="in">
                    <b className="text-[17px] font-medium">Диагностика ПЛК</b>
                    <div>
                      <div className="big">100</div>
                      <span className="text-xs text-teal-700">
                        приоритет из 100
                      </span>
                    </div>
                    <dl>
                      <dt>Спрос</dt>
                      <dd>1 из 1 вакансии</dd>
                      <dt>Покрытие</dt>
                      <dd>0% · отсутствует</dd>
                    </dl>
                  </div>
                </article>
                <article className="tcard">
                  <header>
                    <span>Программа · Промышленная автоматизация</span>
                    <span>72 ч</span>
                  </header>
                  <div className="in">
                    <p className="doc">
                      <span className="dim">Модуль 1: Контроллеры</span>
                      <br />
                      РО 1.1: Подключение ПЛК
                    </p>
                    <span className="text-xs text-slate-500">
                      Диагностики нет в подтверждённом полном комплекте
                    </span>
                  </div>
                </article>
              </div>
              <div className="trace-foot">
                <div className="steps">
                  <span>
                    <Plus size={15} className="text-lime" />
                    <b>Практическая работа на 4 ч</b> за счёт прежней практики
                  </span>
                  <span>
                    <b>Собеседование</b> на стенде конвейера
                  </span>
                </div>
                <p className="delta">
                  Прогноз индекса соответствия <strong>25% → 75%</strong>
                </p>
              </div>
            </div>
          </figure>
        </section>

        <div className="audience">
          <section id="colleges" aria-labelledby="colleges-h">
            <h2 id="colleges-h" className="display">
              Колледжам
            </h2>
            <p className="lede">
              Методист видит, чем программа расходится с требованиями
              работодателей региона, и готовит изменения с доказательствами для
              согласования.
            </p>
            <div className="entries">
              {[
                [
                  "/market",
                  "Анализ рынка труда",
                  "Импорт вакансий из файла, по ссылке или текстом с проверкой дублей",
                ],
                [
                  "/analysis",
                  "Выявление дефицита навыков",
                  "Спрос, покрытие и приоритет каждой компетенции с цитатами",
                ],
                [
                  "/curriculum",
                  "Обновление учебных программ",
                  "Черновик изменения, часы, согласование и выгрузка в DOCX",
                ],
              ].map(([href, t, d]) => (
                <Link key={href} href={href}>
                  <b>{t}</b>
                  <span>{d}</span>
                  <ArrowUpRight />
                </Link>
              ))}
            </div>
          </section>
          <section id="students" aria-labelledby="students-h">
            <h2 id="students-h" className="display">
              Студентам
            </h2>
            <p className="lede">
              Навык подтверждается действием: измерениями на стенде и
              объяснением вывода.
            </p>
            <div className="entries">
              {[
                [
                  "Практические задания",
                  "Работы из утверждённой версии программы",
                ],
                [
                  "Технические собеседования",
                  "Диалог с интервьюером по ходу диагностики",
                ],
                [
                  "Проверка профессиональных навыков",
                  "Балл с переходами к измерениям и ответам",
                ],
              ].map(([t, d]) => (
                <Link key={t} href="/interview">
                  <b>{t}</b>
                  <span>{d}</span>
                  <ArrowUpRight />
                </Link>
              ))}
            </div>
          </section>
        </div>

        <section id="how" className="band" aria-labelledby="how-h">
          <div className="wrap">
            <div className="band-head">
              <h2 id="how-h" className="display">
                Один сценарий от вакансии до оценки
              </h2>
              <p className="lede">
                Пять шагов, которые проходит колледж. Пример взят из учебного
                сценария: вакансия требует диагностики ПЛК, а в программе её
                нет.
              </p>
            </div>
            <Workflow />
          </div>
        </section>

        <section id="features" aria-label="Возможности">
          <div className="wrap">
            <div className="feature">
              <div>
                <span className="kicker">Рынок труда региона</span>
                <h3>Выборка вакансий, которой можно доверять</h3>
                <p>
                  Карточки приходят из Enbek.kz, CSV, JSON или вставленного
                  текста. Перед сохранением импорт показывает новые записи,
                  дубли и новые версии уже загруженных вакансий. Решение по
                  каждому совпадению принимает человек.
                </p>
              </div>
              <div className="mini">
                <div className="bar">
                  <b>Рынок труда</b>
                  <span>Фильтры: Атырауская область · опыт любой</span>
                </div>
                <table>
                  <thead>
                    <tr>
                      <th>Вакансия</th>
                      <th>Город</th>
                      <th>Импорт</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ["Инженер КИПиА", "Атырау", "imported", "Добавлена"],
                      [
                        "Инженер АСУТП отдела КИПиА",
                        "Макат",
                        "imported",
                        "Добавлена",
                      ],
                      [
                        "Ведущий инженер по АСУТП",
                        "Атырау",
                        "update",
                        "Новая версия",
                      ],
                      [
                        "Инженер по автоматизации",
                        "Кызылорда",
                        "duplicate",
                        "Дубликат",
                      ],
                    ].map(([t, c, cls, s]) => (
                      <tr key={t}>
                        <td>{t}</td>
                        <td>{c}</td>
                        <td>
                          <span className={"tag " + cls}>{s}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="feature flip">
              <div>
                <span className="kicker">Объяснимый анализ дефицита</span>
                <h3>Каждая цифра раскрывается до цитаты</h3>
                <p>
                  Покрытие оценивается по шкале: упоминание, метод, практика,
                  практика с критерием. Нажмите на компетенцию, чтобы увидеть
                  фрагмент вакансии и фрагмент программы, на которых основан
                  уровень.
                </p>
              </div>
              <HeatDemo />
            </div>

            <div className="pair">
              <article>
                <span className="kicker text-[14px] text-teal-600">
                  Оптимизация программы
                </span>
                <h3 className="text-[28px] leading-tight font-[540] tracking-[-0.025em]">
                  Часы перераспределяются по правилам, а не на глаз
                </h3>
                <p className="text-slate-700">
                  Задайте, на сколько можно сократить прежнюю практику.
                  Защищённые темы не трогаются, а при нехватке часов
                  согласование блокируется с объяснением.
                </p>
                <HoursDemo />
              </article>
              <article>
                <span className="kicker text-[14px] text-teal-600">
                  AI-собеседование
                </span>
                <h3 className="text-[28px] leading-tight font-[540] tracking-[-0.025em]">
                  Интервьюер спрашивает о том, что студент уже сделал
                </h3>
                <p className="text-slate-700">
                  Вопросы опираются на этап и наблюдения в журнале. По умолчанию
                  они формируются локально, при подключённой модели формулировку
                  выбирает AI. Подсказки фиксируются в диалоге.
                </p>
                <div className="mini">
                  <div className="bar">
                    <b>Разбор наблюдений</b>
                    <span>Локальный режим</span>
                  </div>
                  <div className="chat">
                    <div className="msg own">
                      <span className="who">Ответ · 6</span>
                      B1 = 1, а на входе I0.0 = 0. Сигнал теряется по пути к
                      контроллеру.
                    </div>
                    <div className="msg them">
                      <span className="who">Интервьюер · 7</span>
                      Что вы ожидали бы увидеть на Q0.0, если вход исправен?
                    </div>
                    <div className="msg them hint">
                      <span className="who">Подсказка 2</span>
                      Вспомните условие: Q0.0 = START И I0.0.
                    </div>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        <section className="lab-band" aria-labelledby="lab-h">
          <div className="wrap">
            <div className="band-head mb-0">
              <div>
                <span className="kicker mb-2 block text-[14px]">
                  Интерактивная виртуальная лаборатория
                </span>
                <h3
                  id="lab-h"
                  className="display text-[clamp(30px,3.6vw,48px)]"
                >
                  Найдите, где пропадает сигнал
                </h3>
              </div>
              <p>
                Объект перед датчиком, START нажат, а лента стоит. Измерьте
                точки, сравните показания и выберите участок отказа. Здесь
                неисправность задана заранее, в собеседовании её выбирает сервер
                и меняет при повторе.
              </p>
            </div>
            <LabDemo />
          </div>
        </section>

        <section className="band tight" aria-labelledby="score-h">
          <div className="wrap">
            <div className="feature border-0 py-0">
              <div>
                <span className="kicker">Оценка студентов</span>
                <h3 id="score-h">От итогового балла к каждому действию</h3>
                <p>
                  Отчёт раскладывает результат по критериям. У каждого критерия
                  есть ссылки на наблюдения в журнале и реплики диалога, поэтому
                  преподаватель проверяет вывод, а не только число.
                </p>
              </div>
              <div className="mini">
                <div className="bar">
                  <b>Отчёт о попытке</b>
                  <span className="tag ok">Проверено преподавателем</span>
                </div>
                <div className="pad flex flex-wrap items-baseline justify-between gap-2">
                  <span className="report-score">93 из 100 баллов</span>
                  <span className="text-xs text-slate-500">
                    Самостоятельно · подсказки: 1
                  </span>
                </div>
                <table>
                  <tbody>
                    {[
                      ["Измерения", 30, 30, "Наблюдения № 2, № 3, № 4"],
                      ["Локализация", 30, 30, "Наблюдения № 3, № 4"],
                      ["Аргументация", 18, 25, "Реплика № 8 · преподаватель"],
                      ["Новая ситуация", 15, 15, "Реплика № 10"],
                    ].map(([k, p, m, ref]) => (
                      <tr key={k}>
                        <td className="w-[34%]">
                          {k}
                          <span className="block text-xs text-slate-500">
                            {ref}
                          </span>
                        </td>
                        <td>
                          <span className="meter">
                            <i>
                              <b
                                style={{
                                  width: (100 * Number(p)) / Number(m) + "%",
                                }}
                              />
                            </i>
                          </span>
                        </td>
                        <td className="num text-right whitespace-nowrap">
                          {p} / {m}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="pad border-t text-xs text-slate-500">
                  Пример отчёта. Аргументация: причинная связь 10, связь с
                  наблюдениями 8, различение фактов и предположений 0.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="band" aria-labelledby="faq-h">
          <div className="wrap faq">
            <h2 id="faq-h" className="display">
              Вопросы
            </h2>
            <div>
              {faq.map(({ q, a }) => (
                <details key={q}>
                  <summary>
                    {q}
                    <Plus size={20} />
                  </summary>
                  <div>
                    {a.map((p) => (
                      <p key={p}>{p}</p>
                    ))}
                  </div>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="final">
        <div className="wrap">
          <div className="row">
            <div>
              <h2 className="display">Начните с вакансий своего региона</h2>
              <p>
                Создайте проект, загрузите выборку и программу, и первый анализ
                покажет, где программа расходится с рынком.
              </p>
            </div>
            <Link className="btn lime" href="/dashboard">
              Открыть платформу
            </Link>
          </div>
          <div className="site-foot">
            <div className="grid gap-3">
              <Logo tone="light" />
              <p className="max-w-[52ch] text-[13px]">
                Платформа для колледжей Казахстана. Учебный стенд моделирует
                дискретные сигналы и не подключается к физическому оборудованию.
              </p>
            </div>
            <nav aria-label="Ссылки в подвале">
              {nav.map(([href, label]) => (
                <a key={href} href={href}>
                  {label}
                </a>
              ))}
              <Link href="/dashboard">Войти</Link>
            </nav>
          </div>
        </div>
      </footer>
    </div>
  );
}
