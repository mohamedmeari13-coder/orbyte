import { notFound } from "next/navigation";

/** Any address the store does not have shows the store's own "not here" page, with its header and footer. */
export default function Unknown() {
  notFound();
}
