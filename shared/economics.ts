export const defaults = {
  price: "0.02", calls: "1000", upstream: "0.005", infrastructure: "0.001", facilitator: "0.001",
  feePercent: "0", fixedFee: "0", subscription: "0", failurePercent: "2", failedCost: "0.005",
  monitoring: "0", support: "0", refunds: "0",
};
export function micro(value: string) {
  if (!/^\d{1,10}(\.\d{1,6})?$/.test(value)) throw new Error("Use nonnegative amounts with at most six decimals.");
  const [units, fraction=""] = value.split(".");
  return BigInt(units) * 1000000n + BigInt(fraction.padEnd(6,"0"));
}
export function decimal(value: bigint) {
  const magnitude = value < 0n ? -value : value;
  const fraction = String(magnitude % 1000000n).padStart(6,"0").replace(/0+$/,"");
  return (value < 0n ? "-" : "") + String(magnitude / 1000000n) + (fraction ? "." + fraction : "");
}

export function economics(values: typeof defaults) {
  const count = values.calls;
  if (!/^[1-9]\d{0,8}$/.test(count)) throw new Error("Enter a positive whole number of attempts.");
  const attempts = BigInt(count);
  const percentage = 100000000n;
  const fees = micro(values.feePercent);
  const failure = micro(values.failurePercent);
  if (fees > percentage || failure > percentage) throw new Error("Percentages must be between 0 and 100.");
  const failed = (attempts * failure + percentage / 2n) / percentage;
  const delivered = attempts - failed;
  const gross = delivered * micro(values.price);
  const platform = gross * fees / percentage + delivered * micro(values.fixedFee) + micro(values.subscription);
  const sellerCost = delivered * micro(values.upstream) + failed * micro(values.failedCost) + micro(values.refunds);
  const gatewayCost = attempts * (micro(values.infrastructure) + micro(values.facilitator)) + micro(values.monitoring) + micro(values.support);
  const seller = gross - platform - sellerCost;
  return {
    "Expected deliveries": String(delivered), "Gross seller volume": decimal(gross),
    "Seller contribution": decimal(seller), "Platform revenue": decimal(platform),
    "Platform costs": decimal(gatewayCost), "Platform contribution": decimal(platform - gatewayCost),
    "Seller contribution per delivery": delivered ? decimal(seller / delivered) : "Unavailable",
    "Seller break-even price": delivered && fees < percentage
      ? decimal(((sellerCost + micro(values.subscription) + delivered * micro(values.fixedFee)) * percentage
          + delivered * (percentage - fees) - 1n) / (delivered * (percentage - fees))) : "Unavailable",
  };
}
