import { useMutation } from "@tanstack/react-query";
export const useSave = () =>
  useMutation({
    mutationFn: save,
    onSettled: refresh,
    onMutate: snapshot,
  });
