export const Orders = ({ rows }: { rows: Row[] }) => <List rows={rows} />;
import type { UseQueryResult } from "@tanstack/react-query";
import { type UseMutationResult, useQueryClient, useMutation } from "@tanstack/react-query";
