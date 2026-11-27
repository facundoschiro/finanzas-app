"use client";

import React, { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader } from "@/components/ui/primitives";
import { useFinance } from "@/context/finance-context";
import { formatMoney } from "@/lib/utils";

const CARD_PALETTE_LIGHT = ["#111318", "#0284c7", "#059669", "#d97706", "#4f46e5"];
const CARD_PALETTE_DARK = ["#34d399", "#38bdf8", "#818cf8", "#fbbf24", "#fb7185"];

export function ProjectionAndUsdCharts() {
  const { futureCommitments, historicalUsdSeries, theme, state } = useFinance();

  const isDark = theme === "dark";
  const cardPalette = isDark ? CARD_PALETTE_DARK : CARD_PALETTE_LIGHT;

  const cardNames = useMemo(() => {
    const names = new Set<string>();
    for (const pt of futureCommitments) {
      Object.keys(pt.byCard).forEach((k) => names.add(k));
    }
    return Array.from(names);
  }, [futureCommitments]);

  const commitmentsChartData = useMemo(
    () =>
      futureCommitments.map((pt) => {
        const row: Record<string, string | number> = {
          label: pt.label,
          total: pt.totalArs,
        };
        for (const name of cardNames) {
          row[name] = pt.byCard[name] ?? 0;
        }
        return row;
      }),
    [futureCommitments, cardNames]
  );

  const chartGridStroke = isDark ? "#1f2735" : "#e2dfd6";
  const chartTickStyle = {
    fontSize: 11,
    fill: isDark ? "#9ca3af" : "#747b88",
    fontFamily: "var(--font-jetbrains), monospace",
  };
  const chartTooltipStyle: React.CSSProperties = {
    backgroundColor: isDark ? "#11161f" : "#ffffff",
    border: `1px solid ${isDark ? "#2a3446" : "#e2dfd6"}`,
    borderRadius: "12px",
    color: isDark ? "#f3f4f6" : "#111318",
    fontSize: "12px",
    boxShadow: isDark ? "none" : "0 8px 20px rgba(17,19,24,0.08)",
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
            Sueldo comprometido a futuro (12 meses)
          </h3>
          <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
            Proyección de cuotas pendientes por tarjeta en pesos nominales
          </p>
        </CardHeader>
        <CardContent>
          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={commitmentsChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                <XAxis
                  dataKey="label"
                  tick={chartTickStyle}
                  stroke={chartGridStroke}
                  minTickGap={16}
                />
                <YAxis
                  tick={chartTickStyle}
                  stroke={chartGridStroke}
                  tickFormatter={(v) =>
                    v >= 1000000
                      ? `${(v / 1000000).toFixed(1)}M`
                      : `${Math.round(v / 1000)}k`
                  }
                />
                <Tooltip
                  contentStyle={chartTooltipStyle}
                  formatter={(val) => formatMoney(Number(val ?? 0), "ARS")}
                />
                <Legend wrapperStyle={{ fontSize: 11, color: chartTickStyle.fill }} />
                {cardNames.length === 0 ? (
                  <Bar
                    dataKey="total"
                    name="Sin cuotas"
                    fill={isDark ? "#2a3446" : "#d6d3cb"}
                  />
                ) : (
                  cardNames.map((name, idx) => (
                    <Bar
                      key={name}
                      dataKey={name}
                      stackId="cards"
                      fill={cardPalette[idx % cardPalette.length]}
                      radius={
                        idx === cardNames.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]
                      }
                    />
                  ))
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
            Evolución histórica en USD constantes
          </h3>
          <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
            Calculado con la cotización histórica sellada de cada período ({state.exchangeRates.length} registros)
          </p>
        </CardHeader>
        <CardContent>
          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={historicalUsdSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                <XAxis
                  dataKey="label"
                  tick={chartTickStyle}
                  stroke={chartGridStroke}
                  minTickGap={16}
                />
                <YAxis
                  tick={chartTickStyle}
                  stroke={chartGridStroke}
                  tickFormatter={(v) => `$${v}`}
                />
                <Tooltip
                  contentStyle={chartTooltipStyle}
                  formatter={(val) => formatMoney(Number(val ?? 0), "USD")}
                />
                <Legend wrapperStyle={{ fontSize: 11, color: chartTickStyle.fill }} />
                <Line
                  type="monotone"
                  dataKey="ingresosUsd"
                  name="Ingresos USD"
                  stroke={isDark ? "#34d399" : "#059669"}
                  strokeWidth={2.25}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="egresosUsd"
                  name="Egresos USD"
                  stroke={isDark ? "#fb7185" : "#e11d48"}
                  strokeWidth={2.25}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="ahorroUsd"
                  name="Ahorro USD"
                  stroke={isDark ? "#818cf8" : "#4f46e5"}
                  strokeWidth={2.25}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
