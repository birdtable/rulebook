export function LoadFailed({ error }: { error: ApiError }) {
  return <p role="alert">{causeText(error.code)}</p>;
}
