import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
export function App() {
  const client = new QueryClient();
  return <QueryClientProvider client={client}><p /></QueryClientProvider>;
}
