export const publicDemo = {
  id: "36fb313b-c571-4616-b551-019e8a66b7ef",
  name: "sample_weather_forecast",
  description: "Read a synthetic weather forecast for Sofia or Lisbon.",
  price: "0.02",
  payTo: "0xA34e2422B93229F4980B68D522aC50bAdc4a5C18",
  upstreamPath: "/api/demo/forecast",
  guidePath: "/docs/seller/testnet-demo",
  input: { city: "Sofia", days: 2 },
};

const forecasts = { Sofia: ["Cloudy", "Sunny"], Lisbon: ["Sunny", "Clear"] };

export type DemoCity = keyof typeof forecasts;

export const publicDemoSchema = {
  type: "object" as const,
  properties: {
    city: { type: "string", enum: Object.keys(forecasts) },
    days: { type: "integer", minimum: 1, maximum: 2 },
  },
  required: ["city", "days"],
  additionalProperties: false as const,
};

export function publicDemoForecast(city: unknown, days: unknown) {
  if (typeof city !== "string" || !Object.hasOwn(forecasts, city) || (days !== 1 && days !== 2)) return;
  return { city, forecast: forecasts[city as DemoCity].slice(0, days), synthetic: true };
}
