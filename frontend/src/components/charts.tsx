import { useState } from "react";
import {
  AreaChart,
  Area,
  ResponsiveContainer,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import { ChevronDown } from "lucide-react";
import { type Vacancy } from "@/lib/api";
import { locale } from "@/lib/ru";
const day = new Intl.DateTimeFormat(locale, {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Atyrau",
});
export default function Trend({ jobs }: { jobs: Vacancy[] }) {
  const [days, setDays] = useState(14);
  const [today] = useState(() => Date.now());
  const counts = new Map<string, number>();
  const key = (t: number) =>
    new Date(t + 5 * 3600000).toISOString().slice(0, 10);
  for (const job of jobs) {
    const d = key(Date.parse(job.created_at));
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  const series = Array.from({ length: days }, (_, i) => {
    const time = today - (days - 1 - i) * 86400000;
    return {
      day: day.format(time).replace(".", ""),
      count: counts.get(key(time)) ?? 0,
    };
  });
  return (
    <section className="panel chart">
      <div className="panel-head">
        <h2>Динамика вакансий</h2>
        <div className="period">
          <select
            aria-label="Период"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {[7, 14, 30].map((x) => (
              <option key={x} value={x}>
                {x} дней
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </div>
      </div>
      {jobs.length ? (
        <div className="plot" aria-label="Вакансии, добавленные по дням">
          <ResponsiveContainer
            width="100%"
            height="100%"
            minWidth={1}
            minHeight={1}
          >
            <AreaChart
              data={series}
              margin={{ top: 12, bottom: 2, right: 24, left: 0 }}
            >
              <defs>
                <linearGradient id="mint" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0bb199" stopOpacity={0.26} />
                  <stop offset="100%" stopColor="#0bb199" stopOpacity={0.015} />
                </linearGradient>
              </defs>
              <CartesianGrid
                vertical={false}
                stroke="#e6eaed"
                strokeDasharray="4 4"
              />
              <XAxis
                dataKey="day"
                tickLine={false}
                axisLine={false}
                minTickGap={20}
                tickMargin={10}
                interval="preserveStartEnd"
                tick={{ fontSize: 11, fill: "#697688" }}
              />
              <YAxis
                allowDecimals={false}
                width={32}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11, fill: "#697688" }}
                tickMargin={10}
              />
              <Tooltip
                cursor={{ stroke: "#9eccc4", strokeDasharray: "4 4" }}
                contentStyle={{
                  border: "1px solid #e5e9ef",
                  borderRadius: 9,
                  fontSize: 12,
                }}
              />
              <Area
                isAnimationActive={false}
                dataKey="count"
                name="Добавлено"
                type="monotone"
                stroke="#009e87"
                strokeWidth={2.6}
                dot={
                  days <= 14 ? { r: 3, strokeWidth: 2, fill: "#fff" } : false
                }
                activeDot={{ r: 5 }}
                fill="url(#mint)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="center">Пока нет вакансий</div>
      )}
    </section>
  );
}
