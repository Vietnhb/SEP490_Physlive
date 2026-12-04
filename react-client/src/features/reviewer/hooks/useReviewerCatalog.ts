import { useMemo } from "react";
import { useResource } from "../../../shared/hooks/operationsData";

/** Vietnamese names for topic codes (KINEMATICS) and quantity keys (initial_velocity),
 *  read from the two small label lists every signed-in role may read (not the full schemas with their definitions). */
type ReviewerCatalog = { topics: string[]; topicName: (code?: string | null) => string; quantityLabel: (key?: string | null) => string; humanize: (text?: string | null) => string };

type TopicRow = { topic?: string | null; name?: string | null; lifecycleStatus?: string | null };
type QuantityRow = { key?: string | null; label?: string | null };

function topicMap(rows: TopicRow[]) {
  const topics = new Map<string, string>();
  const ordered = [...rows].sort((a, b) => Number(b.lifecycleStatus === "APPROVED") - Number(a.lifecycleStatus === "APPROVED"));
  for (const row of ordered) if (row.topic && row.name && !topics.has(row.topic)) topics.set(row.topic, row.name);
  return topics;
}

function quantityMap(rows: QuantityRow[]) {
  const quantities = new Map<string, string>();
  for (const row of rows) if (row.key && row.label && !quantities.has(row.key)) quantities.set(row.key, row.label);
  return quantities;
}

const prettyKey = (key: string) => key.replaceAll("_", " ");

export function useReviewerCatalog(): ReviewerCatalog {
  const { data: topicRows } = useResource<TopicRow[]>("/schemas/topic-names");
  const { data: quantityRows } = useResource<QuantityRow[]>("/schemas/quantity-labels");
  const topics = useMemo(() => topicMap(topicRows ?? []), [topicRows]);
  const quantities = useMemo(() => quantityMap(quantityRows ?? []), [quantityRows]);
  const quantityLabel = (key?: string | null) => key ? quantities.get(key) ?? prettyKey(key) : "";
  return {
    topics: Array.from(topics.keys()),
    topicName: code => code ? topics.get(code) ?? code : "",
    quantityLabel,
    // Replace snake_case quantity keys inside AI-generated sentences, e.g. "đại lượng initial_position".
    humanize: text => text ? text.replaceAll(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g, key => {
      const label = quantities.get(key);
      return label ? `“${label}”` : `“${prettyKey(key)}”`;
    }) : "",
  };
}
