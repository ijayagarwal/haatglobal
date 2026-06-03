import {
  addProductToCollection,
  removeProductFromCollection,
} from "@/lib/admin/collection-actions";

type Item = {
  productId: string;
  titleEn: string;
  slug: string;
  status: string;
  position: number;
};

export function CollectionProductsForm({
  collectionId,
  current,
}: {
  collectionId: string;
  current: Item[];
}) {
  return (
    <div className="flex flex-col gap-4">
      {current.length === 0 ? (
        <p className="text-body-sm text-stone">No pieces yet.</p>
      ) : (
        <ul className="divide-mist flex flex-col divide-y">
          {current.map((p) => (
            <li
              key={p.productId}
              className="flex flex-wrap items-baseline justify-between gap-3 py-3"
            >
              <div className="min-w-0 flex-1">
                <p className="text-body text-ink truncate">{p.titleEn}</p>
                <p className="text-caption text-stone">
                  <span className="font-mono">/products/{p.slug}</span> · pos {p.position} ·{" "}
                  {p.status}
                </p>
              </div>
              <form action={removeProductFromCollection}>
                <input type="hidden" name="collectionId" value={collectionId} />
                <input type="hidden" name="productId" value={p.productId} />
                <button
                  type="submit"
                  className="text-body-sm text-stone hover:text-madder underline-offset-4 hover:underline"
                >
                  Remove
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}

      <form action={addProductToCollection} className="border-mist rounded-card border p-3">
        <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
          Add piece by product ID
        </p>
        <input type="hidden" name="collectionId" value={collectionId} />
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            name="productId"
            required
            placeholder="UUID"
            className="border-mist bg-paper focus:border-ink text-body-sm font-mono flex-1 min-w-[280px] rounded-card border px-3 py-2 outline-none"
          />
          <input
            type="number"
            name="position"
            min={0}
            max={9999}
            defaultValue={current.length}
            className="border-mist bg-paper focus:border-ink text-body-sm tabular-nums w-24 rounded-card border px-3 py-2 outline-none"
            aria-label="Position"
          />
          <button
            type="submit"
            className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper rounded-card border bg-paper px-4 py-2 transition-colors"
          >
            Add
          </button>
        </div>
        <p className="text-caption text-stone mt-2">
          Product must already be published. Only the product ID is needed — find it on the seller's
          listings table or by URL.
        </p>
      </form>
    </div>
  );
}
