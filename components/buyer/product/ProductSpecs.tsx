import { t } from "@/lib/i18n/t";
import {
  formatDimensions,
  formatWeight,
  isDimensionUnit,
  isWeightUnit,
} from "@/lib/listing/measurements";

export type ProductSpecsInput = {
  weightValue: number | null;
  weightUnit: string | null;
  weightG: number | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  dimensionUnit: string | null;
  sellerCity: string | null;
  sellerState: string | null;
};

/**
 * The quiet facts of a piece — weight in the unit its maker measured it in
 * (a gem stays in carats), its size, and where it ships from. Availability
 * already sits with the buy button, so it isn't repeated here. Renders
 * nothing when none of these are on file.
 */
export function ProductSpecs({
  input,
  className,
}: {
  input: ProductSpecsInput;
  className?: string;
}) {
  const rows: Array<[string, string]> = [];

  const weight =
    input.weightValue && input.weightValue > 0 && isWeightUnit(input.weightUnit)
      ? formatWeight(input.weightValue, input.weightUnit)
      : input.weightG && input.weightG > 0
        ? formatWeight(input.weightG, "g")
        : null;
  if (weight) rows.push([t("product.specsWeight"), weight]);

  const size = formatDimensions(
    { lengthCm: input.lengthCm, widthCm: input.widthCm, heightCm: input.heightCm },
    isDimensionUnit(input.dimensionUnit) ? input.dimensionUnit : "cm",
  );
  if (size) rows.push([t("product.specsSize"), size]);

  const place = [input.sellerCity, input.sellerState].filter(Boolean).join(", ");
  if (place) rows.push([t("product.specsShipsFrom"), t("product.specsShipsFromValue", { place })]);

  if (rows.length === 0) return null;

  return (
    // Rendered twice on the product page (mobile + desktop reading order),
    // so no ids here.
    <section className={className}>
      <h2 className="text-label text-stone mb-3 uppercase tracking-[2px]">
        {t("product.specsTitle")}
      </h2>
      <dl className="text-body-sm grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-stone">{label}</dt>
            <dd className="text-ink tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
