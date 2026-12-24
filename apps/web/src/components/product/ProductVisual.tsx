import type { CategoryKind } from "@orbyte/shared";
import type { Dims, Picture } from "@/lib/types";
import { DeviceDrawing, familyFor, measuredSides } from "../drawing/DeviceDrawing";

interface Props {
  name: string;
  kind: CategoryKind | string;
  model?: { family?: string; material?: string } | null;
  color?: string | null;
  accent?: string;
  dims?: Dims;
  image?: Picture | null;
  /** Show dimension lines, with these labels (only drawn when dims are known). */
  measure?: { w: string; h?: string } | null;
  sizes?: string;
  priority?: boolean;
  className?: string;
  aspect?: number;
}

/** A product's real photograph when staff uploaded one, otherwise its technical drawing. */
export function ProductVisual({ name, kind, model, color, accent, dims, image, measure, sizes = "(max-width: 700px) 50vw, 300px", priority, className, aspect }: Props) {
  if (image)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- pictures come resized from the API (srcset)
      <img className={className} src={image.url} srcSet={image.srcset} sizes={sizes} alt={image.alt || name} width={image.width ?? undefined} height={image.height ?? undefined} loading={priority ? "eager" : "lazy"} decoding="async" />
    );
  const family = familyFor(kind, model);
  const sides = measuredSides(family);
  const m = measure && dims && sides !== "none" ? { w: measure.w, h: sides === "both" ? measure.h : undefined } : null;
  return <DeviceDrawing className={className} family={family} color={color} material={model?.material} accent={accent} dims={dims} measure={m} title={name} aspect={aspect} />;
}
