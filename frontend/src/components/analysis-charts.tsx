import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { type Skill, type Match, pct, score } from "@/lib/analysis";

function compare(data: Skill[], both: boolean) {
  const series = data.map((s) => ({
    name: s.name,
    demand: Number((100 * s.demand).toFixed(1)),
    coverage: s.coverage == null ? null : s.coverage * 100,
  }));
  return (
    <section className="panel p-5">
      <h2 className="mb-3">
        {both ? "Спрос и покрытие" : "Востребованные компетенции"}
      </h2>
      <ResponsiveContainer
        width="100%"
        height={Math.max(210, series.length * 49 + 65)}
        minWidth={0}
      >
        <BarChart
          data={series}
          layout="vertical"
          margin={{ right: 18, left: 0, top: 4 }}
          barSize={11}
        >
          <CartesianGrid
            horizontal={false}
            stroke="#e6edf0"
            strokeDasharray="3 4"
          />
          <XAxis
            type="number"
            domain={[0, 100]}
            unit="%"
            tick={{ fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            dataKey="name"
            type="category"
            width={125}
            interval={0}
            tick={{ fontSize: 11, fill: "#465469" }}
            tickFormatter={(s: string) =>
              s.length > 31 ? s.slice(0, 29) + "…" : s
            }
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "#f3f7f9" }}
            contentStyle={{
              borderRadius: 10,
              fontSize: 12,
              maxWidth: 250,
              whiteSpace: "normal",
            }}
          />
          <Bar
            isAnimationActive={false}
            name="Спрос"
            dataKey="demand"
            unit="%"
            fill="#008671"
            radius={[0, 4, 4, 0]}
          />
          {both && (
            <Bar
              isAnimationActive={false}
              name="Покрытие"
              dataKey="coverage"
              unit="%"
              fill="#7997dd"
              radius={[0, 4, 4, 0]}
            />
          )}
          {both && (
            <Legend
              iconType="circle"
              iconSize={8}
              wrapperStyle={{ fontSize: 12 }}
            />
          )}
        </BarChart>
      </ResponsiveContainer>
    </section>
  );
}
function cell(matches: Match[], id: string) {
  const all = matches.filter(
    (m) =>
      m.module_id === id &&
      m.review_status !== "rejected" &&
      (!m.requires_confirmation || m.review_status === "confirmed"),
  );
  const confirmed = all.filter((m) => m.review_status === "confirmed");
  const values = (confirmed.length ? confirmed : all).flatMap((m) =>
    m.coverage_level == null ? [] : [m.coverage_level],
  );
  const max = values.length ? Math.max(...values) : null;
  return (
    <td key={id}>
      <div
        className="rounded p-2 text-center font-medium"
        style={{
          background:
            max == null
              ? "#f5f7fa"
              : max === 0
                ? "#fee2e2"
                : "rgba(0,134,113," + (max * 0.85 + 0.1) + ")",
          color: max && max >= 0.75 ? "white" : "#334155",
        }}
      >
        {pct(max)}
      </div>
    </td>
  );
}
export function AnalysisCharts({
  rows,
  matches,
  modules,
  choose,
}: {
  rows: Skill[];
  matches: Map<string, Match[]>;
  modules: { module_id: string; module_name: string }[];
  choose: (id: string) => void;
}) {
  const priority = rows
    .filter((s) => s.gap != null && s.gap > 0)
    .sort((a, b) => Number(b.gap) - Number(a.gap));
  return (
    <>
      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        {compare(rows.slice(0, 8), false)}
        {rows.some((r) => r.coverage != null) ? (
          compare(rows.filter((r) => r.coverage != null).slice(0, 8), true)
        ) : (
          <section className="panel grid content-center gap-2 p-6">
            <h2>Спрос и покрытие</h2>
            <p className="text-sm text-slate-500">
              Сравнение появится, когда хотя бы для одной компетенции будет
              известно покрытие.
            </p>
          </section>
        )}
      </div>
      {modules.length > 0 && (
        <section className="panel overflow-hidden">
          <h2 className="p-5">Покрытие по модулям</h2>
          <div className="overflow-auto">
            <table>
              <thead>
                <tr>
                  <th>Компетенция</th>
                  {modules.map((m) => (
                    <th
                      className="min-w-32 max-w-56 whitespace-normal"
                      key={m.module_id}
                    >
                      {m.module_name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} onClick={() => choose(s.id)}>
                    <td>
                      <button>{s.name}</button>
                    </td>
                    {modules.map((m) =>
                      cell(matches.get(s.id) ?? [], m.module_id),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="px-5 py-3 text-xs text-slate-500">
            Прочерк означает, что нет подтверждающего материала для этой пары.
            Цвет показывает уровень покрытия от 0 до 100%.
          </p>
        </section>
      )}
      <section className="panel overflow-hidden">
        <h2 className="p-5">Приоритетные дефициты</h2>
        {priority.length ? (
          <div className="overflow-auto">
            <table>
              <thead>
                <tr>
                  <th>Компетенция</th>
                  <th>Спрос</th>
                  <th>Покрытие</th>
                  <th>Балл из 100</th>
                </tr>
              </thead>
              <tbody>
                {priority.map((r) => (
                  <tr key={r.id} onClick={() => choose(r.id)}>
                    <td>
                      <button className="font-medium text-primary">
                        {r.name}
                      </button>
                    </td>
                    <td>{pct(r.demand)}</td>
                    <td>{pct(r.coverage)}</td>
                    <td>
                      <b className="text-slate-800">{score(r.gap)}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="px-5 pb-5 text-sm text-slate-500">
            {rows.some((r) => r.coverage != null)
              ? "Среди оценённых компетенций дефицитов нет."
              : "Недостаточно данных для расчёта."}
          </p>
        )}
      </section>
    </>
  );
}
