export interface Box {
  open(key: string): void;
  open(key: number): void;
  close(): void;
}
