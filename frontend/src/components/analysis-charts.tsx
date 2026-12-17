import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { type Skill, type Match, pct } from "@/lib/analysis";

const levels = [
  ["lv-none", "Нет данных"],
  ["lv-0", "0% отсутствует"],
  ["lv-25", "25% упоминание"],
  ["lv-50", "50% метод"],
  ["lv-75", "75% практика"],
  ["lv-100", "100% оценивание"],
] as const;

function Compare({ data }: { data: Skill[] }) {
  const both = data.some((r) => r.coverage != null);
  // Without coverage the chart would only repeat the matrix's demand column.
  if (!both) return null;
  const series = data.map((s) => ({
    name: s.name,
    demand: Number((100 * s.demand).toFixed(1)),
    coverage: s.coverage == null ? null : s.coverage * 100,
  }));
  return (
    <section className="panel overflow-hidden">
      <div className="panel-head">
        <h2>Спрос и покрытие</h2>
        <span className="legend">
          <span>
            <i className="hourbar-key practice" />
            Спрос
          </span>
          {both && (
            <span>
              <i style={{ background: "var(--color-teal-300)" }} />
              Покрытие
            </span>
          )}
        </span>
      </div>
      <div className="px-2 pt-3 pb-1">
        <ResponsiveContainer
          width="100%"
          height={Math.max(200, series.length * (both ? 40 : 30) + 40)}
          minWidth={0}
        >
          <BarChart
            data={series}
            layout="vertical"
            margin={{ right: 20, left: 4, top: 0, bottom: 0 }}
            barSize={both ? 9 : 12}
            barGap={2}
          >
            <CartesianGrid horizontal={false} stroke="#e1e4dc" />
            <XAxis
              type="number"
              domain={[0, 100]}
              unit="%"
              tick={{ fontSize: 11, fill: "#5d6963" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              dataKey="name"
              type="category"
              width={150}
              interval={0}
              tick={{ fontSize: 11.5, fill: "#26312d" }}
              tickFormatter={(s: string) =>
                s.length > 26 ? s.slice(0, 24) + "…" : s
              }
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: "#f1f7e1" }}
              contentStyle={{
                borderRadius: 6,
                border: "1px solid #dce2da",
                fontSize: 12,
                maxWidth: 260,
                whiteSpace: "normal",
              }}
            />
            <Bar
              isAnimationActive={false}
              name="Спрос"
              dataKey="demand"
              unit="%"
              fill="#163d36"
              radius={[0, 2, 2, 0]}
            />
            {both && (
              <Bar
                isAnimationActive={false}
                name="Покрытие"
                dataKey="coverage"
                unit="%"
                fill="#a9cf8a"
                radius={[0, 2, 2, 0]}
              />
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>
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
    <td key={id} className="cell">
      <span
        className={
          "swatch " + (max == null ? "lv-none" : "lv-" + Math.round(max * 100))
        }
      >
        {max == null ? "—" : pct(max)}
      </span>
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
  const top = [...rows].sort((a, b) => b.demand - a.demand).slice(0, 10);
  return (
    <div
      className={
        "grid items-start gap-4 " +
        (modules.length ? "xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]" : "")
      }
    >
      {modules.length > 0 && (
        <section className="panel overflow-hidden">
          <div className="panel-head">
            <h2>Покрытие по модулям</h2>
          </div>
          <div className="table-wrap heat max-h-[520px]">
            <table>
              <thead>
                <tr>
                  <th className="min-w-40">Компетенция</th>
                  {modules.map((m) => (
                    <th
                      className="max-w-40 min-w-20 whitespace-normal"
                      key={m.module_id}
                      title={m.module_name}
                    >
                      <span className="line-clamp-2">{m.module_name}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} className="row" onClick={() => choose(s.id)}>
                    <td>
                      <button className="text-left">{s.name}</button>
                    </td>
                    {modules.map((m) =>
                      cell(matches.get(s.id) ?? [], m.module_id),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="legend border-t px-4 py-2.5">
            {levels.map(([cls, label]) => (
              <span key={cls}>
                <i className={cls} />
                {label}
              </span>
            ))}
          </div>
        </section>
      )}
      <Compare data={top} />
    </div>
  );
}
