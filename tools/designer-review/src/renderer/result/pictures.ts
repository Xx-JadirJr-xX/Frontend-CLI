import { errorText } from '@platform/renderer/ui/format';
import { useEffect, useState } from 'react';
import type { ScreenResult } from '@tool/shared/model';

export interface Pictures {
  reference: string;
  target: string;
  difference: string;
}

/** The three pictures of a result. */
export function usePictures(projectId: string, runId: string, images: ScreenResult['images']): { pictures: Pictures | null; error: string | null } {
  const [state, setState] = useState<{ pictures: Pictures | null; error: string | null }>({ pictures: null, error: null });
  const { reference, target, difference } = images ?? {};
  useEffect(() => {
    if (!reference || !target || !difference) return;
    let current = true;
    setState({ pictures: null, error: null });
    Promise.all([reference, target, difference].map((file) => window.app.runPicture(projectId, runId, file))).then(
      ([first, second, third]) => current && setState({ pictures: { reference: first!, target: second!, difference: third! }, error: null }),
      (reason: unknown) => current && setState({ pictures: null, error: errorText(reason) }),
    );
    return () => {
      current = false;
    };
  }, [projectId, runId, reference, target, difference]);
  return state;
}
