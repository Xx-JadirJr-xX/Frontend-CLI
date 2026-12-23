import { useEffect, useState } from 'react';

/** An address for a picture that only exists in memory, while it is on the screen. */
export function useUrl(data: Uint8Array<ArrayBuffer> | null | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!data) return setUrl(undefined);
    const made = URL.createObjectURL(new Blob([data]));
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [data]);
  return url;
}
