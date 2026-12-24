export function LoadFailed({ error }: { error: ApiError }) {
  return <p role="alert">{error.message}</p>;
}
