export function LoadFailed({ error }: { error: ApiError }) {
  return <p role="alert">{error.message}</p>;
}
export const onError = (e: Error) => toast.error(e.message);
