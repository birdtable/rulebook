export interface Machine {
  services: { list(): string[] } | null;
}
