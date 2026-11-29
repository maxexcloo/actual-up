import { schemaResolver, useForm } from "@mantine/form";
import { useEffect, useRef } from "react";
import type { z } from "zod";
import { run } from "./api";

type Errors = Record<string, string | undefined>;

/**
 * A form for saved settings. While untouched it follows the server's values and
 * revision; once edited it keeps the revision it started from, so the server rejects
 * a save that would overwrite a change made elsewhere.
 */
export function useSettingsForm<Values extends Record<string, unknown>>(
  schema: z.ZodType,
  values: Values,
  revision: string,
  validate?: (values: Values) => Errors,
) {
  const resolver = schemaResolver(schema, { sync: true });
  const form = useForm<Values>({
    mode: "uncontrolled",
    initialValues: values,
    validate: (current) => ({
      ...resolver(current),
      ...Object.fromEntries(Object.entries(validate?.(current) ?? {}).filter(([, error]) => error)),
    }),
  });
  const baseRevision = useRef(revision);
  const snapshot = JSON.stringify(values);
  useEffect(() => {
    if (form.submitting || form.isDirty()) return;
    form.setInitialValues(values);
    form.reset();
    baseRevision.current = revision;
    // The snapshot stands in for the values object, which changes identity every render.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [form.submitting, revision, snapshot]);
  return {
    form,
    /** Submit with the revision the edit started from; clean up after the server accepts it. */
    submit: (path: string, refresh: () => Promise<void>) =>
      form.onSubmit(async (current) => {
        const saved = await run(path, { ...current, revision: baseRevision.current });
        await refresh();
        if (saved) form.resetDirty();
      }),
  };
}
