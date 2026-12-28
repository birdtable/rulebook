export interface Box {
  open(key: string): void;
  close(): void;
  open(key: number): void;
}
