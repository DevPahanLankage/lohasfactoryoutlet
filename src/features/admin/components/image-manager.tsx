"use client";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { editImage, reorderImages } from "../server/actions";
import type { AdminImage, CatalogueData } from "../contracts";

function uploadFile(file: File, values: Record<string, string>, progress: (value: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const form = new FormData();
    form.append("file", file);
    Object.entries(values).forEach(([key, value]) => form.append(key, value));
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/admin/api/images");
    xhr.timeout = 120000;
    xhr.ontimeout = () =>
      reject(new Error("The upload timed out. Refresh to check its status before retrying."));
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onerror = () => reject(new Error("The upload could not connect. Please try again."));
    xhr.onload = () => {
      try {
        const result: unknown = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) resolve();
        else
          reject(
            new Error(
              typeof result === "object" &&
                result !== null &&
                "error" in result &&
                typeof result.error === "string"
                ? result.error
                : "Image upload failed.",
            ),
          );
      } catch {
        reject(new Error("The upload could not complete. Check your sign-in and try again."));
      }
    };
    xhr.send(form);
  });
}
export function ImageManager({
  productId,
  productName,
  images,
  colours,
}: {
  productId: string;
  productName: string;
  images: AdminImage[];
  colours: CatalogueData["colours"];
}) {
  const router = useRouter(),
    [files, setFiles] = useState<File[]>([]),
    [colour, setColour] = useState(""),
    [alt, setAlt] = useState(productName),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState(0),
    [message, setMessage] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const previews = useMemo(
    () => files.map((file) => ({ file, url: URL.createObjectURL(file) })),
    [files],
  );
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews]);
  async function upload() {
    setBusy(true);
    setMessage("");
    try {
      for (let i = 0; i < files.length; i++) {
        setProgress(0);
        await uploadFile(
          files[i]!,
          {
            product_id: productId,
            colour_id: colour,
            alt_text: alt,
            sort_order: String(images.length + i),
            is_main: String(images.length === 0 && i === 0),
          },
          setProgress,
        );
      }
      setFiles([]);
      if (fileInput.current) fileInput.current.value = "";
      setMessage("Images uploaded.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Upload failed.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="admin-card mt-8 space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Product gallery</h2>
        <p className="mt-1 text-sm text-stone-400">
          Arrange product photos and group them by colour, or keep a general gallery.
        </p>
      </div>
      <div className="grid gap-4 rounded-lg border border-dashed border-stone-300 bg-stone-50 p-5 md:grid-cols-2">
        <label className="space-y-2">
          <span className="block font-medium">Choose images</span>
          <input
            ref={fileInput}
            aria-label="Choose images"
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/avif"
            disabled={busy}
            onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
            className="block w-full text-sm file:mr-3 file:rounded file:border file:border-stone-300 file:bg-white file:px-3 file:py-2"
          />
          <span className="block text-xs text-stone-400">
            JPEG, PNG, WebP or AVIF · up to 8 MB each · still images only
          </span>
        </label>
        <div className="space-y-3">
          <label className="block space-y-2">
            <span className="block">Gallery colour</span>
            <select value={colour} onChange={(e) => setColour(e.target.value)}>
              <option value="">General product gallery</option>
              {colours.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-2">
            <span className="block">Alt text</span>
            <input maxLength={300} value={alt} onChange={(e) => setAlt(e.target.value)} />
          </label>
        </div>
        {!!files.length && (
          <div className="flex flex-wrap gap-3 md:col-span-2">
            {previews.map((p, i) => (
              <Image
                key={i}
                src={p.url}
                alt={`Selected image ${i + 1}`}
                width={80}
                height={80}
                unoptimized
                className="size-20 rounded-lg border border-stone-200 object-cover"
              />
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-4 md:col-span-2">
          <button
            className="admin-button"
            disabled={busy || !files.length || !alt.trim()}
            onClick={upload}
          >
            {busy
              ? progress < 100
                ? `Uploading ${progress}%`
                : "Processing image…"
              : "Upload selected images"}
          </button>
          {busy && (
            <progress
              aria-label="Image upload progress"
              max={100}
              value={progress}
              className="h-2 max-w-44 accent-emerald-900"
            />
          )}
          <p role="status" className="text-sm text-stone-500">
            {message}
          </p>
        </div>
      </div>
      {!images.length ? (
        <p className="py-6 text-center text-sm text-stone-400">
          No images yet. Upload the first image to create the main product image.
        </p>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {images.map((image, index) => (
            <ImageCard
              key={`${image.id}:${image.storage_path}:${image.sort_order}:${image.is_main}`}
              image={image}
              colours={colours}
              index={index}
              images={images}
            />
          ))}
        </div>
      )}
    </section>
  );
}
function ImageCard({
  image,
  colours,
  index,
  images,
}: {
  image: AdminImage;
  colours: CatalogueData["colours"];
  index: number;
  images: AdminImage[];
}) {
  const router = useRouter(),
    [alt, setAlt] = useState(image.alt_text),
    [colour, setColour] = useState(image.colour_id ?? ""),
    [pending, start] = useTransition(),
    [message, setMessage] = useState("");
  const input = (main = image.is_main) => ({
    product_id: image.product_id,
    image_id: image.id,
    colour_id: colour || null,
    alt_text: alt,
    is_main: main,
    sort_order: image.sort_order,
  });
  function mutate(remove = false, main = image.is_main) {
    start(async () => {
      try {
        const result = await editImage(input(main), remove);
        setMessage(result.ok ? "Saved." : result.error.message);
        router.refresh();
      } catch {
        setMessage("The image change could not complete.");
      }
    });
  }
  function move(direction: number) {
    const order = images.map((i) => i.id);
    [order[index], order[index + direction]] = [order[index + direction]!, order[index]!];
    start(async () => {
      const result = await reorderImages(image.product_id, order);
      setMessage(result.ok ? "" : result.error.message);
      router.refresh();
    });
  }
  return (
    <article className="overflow-hidden rounded-lg border border-stone-200">
      <div className="relative aspect-[4/3] bg-stone-100">
        {image.url ? (
          <Image
            src={image.url}
            alt={image.alt_text}
            fill
            unoptimized
            className="object-contain p-3"
          />
        ) : (
          <p className="p-6 text-sm text-stone-500">
            Preview unavailable. Refresh the page to load this image again.
          </p>
        )}
        {image.is_main && (
          <span className="absolute left-3 top-3 rounded-full bg-white px-3 py-1 text-xs font-medium shadow-sm">
            Main image
          </span>
        )}
      </div>
      <div className="space-y-3 p-4">
        <label className="block space-y-1">
          <span className="text-xs text-stone-500">Alt text</span>
          <input value={alt} maxLength={300} onChange={(e) => setAlt(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-stone-500">Colour gallery</span>
          <select value={colour} onChange={(e) => setColour(e.target.value)}>
            <option value="">General gallery</option>
            {colours.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-3 text-xs">
          <button disabled={pending} className="underline" onClick={() => mutate()}>
            Save details
          </button>
          {!image.is_main && (
            <button disabled={pending} className="underline" onClick={() => mutate(false, true)}>
              Set main
            </button>
          )}
          <button
            disabled={pending || index === 0}
            className="underline disabled:text-stone-300"
            onClick={() => move(-1)}
          >
            Move earlier
          </button>
          <button
            disabled={pending || index === images.length - 1}
            className="underline disabled:text-stone-300"
            onClick={() => move(1)}
          >
            Move later
          </button>
          <button
            disabled={pending}
            className="text-red-800 underline"
            onClick={() => {
              if (window.confirm("Delete this image?")) mutate(true);
            }}
          >
            Delete
          </button>
        </div>
        <label className="block text-xs text-stone-500">
          Replace image
          <input
            type="file"
            disabled={pending}
            accept="image/jpeg,image/png,image/webp,image/avif"
            className="mt-2 block w-full text-xs"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file)
                start(async () => {
                  try {
                    await uploadFile(
                      file,
                      {
                        product_id: image.product_id,
                        image_id: image.id,
                        colour_id: colour,
                        alt_text: alt,
                        is_main: String(image.is_main),
                        sort_order: String(image.sort_order),
                      },
                      () => {},
                    );
                    router.refresh();
                  } catch (error) {
                    setMessage(error instanceof Error ? error.message : "Replacement failed.");
                  }
                });
            }}
          />
        </label>
        <p role="status" className="text-xs text-stone-500">
          {pending ? "Saving…" : message}
        </p>
      </div>
    </article>
  );
}
