import { useMutation } from "@tanstack/react-query";
export const useSave = () =>
  useMutation({
    mutationFn: save,
    onMutate: snapshot,
    onSettled: refresh,
  });
