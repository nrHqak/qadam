import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/api";
import { Button } from "./ui/button";

const bucket = supabase?.storage.from(
  process.env.NEXT_PUBLIC_STORAGE_BUCKET || "qadam",
);
export function usePhoto(user: string) {
  return useQuery({
    queryKey: ["photo", user],
    enabled: !!bucket,
    staleTime: 600000,
    refetchInterval: 600000,
    queryFn: async () => {
      const { data } = await bucket!.createSignedUrl(user + "/avatar", 1800);
      return data?.signedUrl ?? null;
    },
  });
}
export function ProfilePhoto({ user }: { user: string }) {
  const client = useQueryClient();
  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (
        file.size > 2 * 1024 * 1024 ||
        !["image/jpeg", "image/png"].includes(file.type)
      )
        throw new Error("Выберите PNG или JPEG до 2 МБ");
      const { error } = await bucket!.upload(user + "/avatar", file, {
        upsert: true,
        contentType: file.type,
        cacheControl: "0",
      });
      if (error)
        throw new Error(
          "Не удалось сохранить фото. Проверьте настройки Storage.",
        );
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["photo", user] }),
  });
  return (
    <div className="mt-4">
      <label>
        Фото профиля (PNG или JPEG до 2 МБ)
        <input
          className="block"
          type="file"
          accept="image/png,image/jpeg"
          disabled={upload.isPending}
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            if (file) upload.mutate(file);
          }}
        />
      </label>
      {upload.error && <p role="alert">{upload.error.message}</p>}
      {upload.isSuccess && (
        <Button variant="ghost" onClick={() => upload.reset()}>
          Сохранено
        </Button>
      )}
    </div>
  );
}
