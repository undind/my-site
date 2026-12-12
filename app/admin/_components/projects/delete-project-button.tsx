"use client";

import { useState, useTransition } from "react";

import { TrashIcon } from "@radix-ui/react-icons";
import { AlertDialog, Button, Flex, IconButton } from "@radix-ui/themes";
import { toast } from "sonner";

import { deleteProjectAction } from "@/app/admin/(home)/projects/_actions/action";

type Props = {
  projectId: string;
  projectTitle: string;
};

export function DeleteProjectButton({
  projectId,
  projectTitle,
}: Props) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleDelete() {
    startTransition(async () => {
      try {
        const result = await deleteProjectAction(projectId);

        if (!result.success) {
          toast.error(result.message ?? "Failed to delete the project.");
          return;
        }

        setOpen(false);
        toast.success("Project was deleted");
      } catch {
        toast.error("Failed to delete the project. Please try again.");
      }
    });
  }

  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isPending) setOpen(nextOpen);
      }}
    >
      <AlertDialog.Trigger>
        <IconButton
          type="button"
          color="red"
          size="1"
          aria-label={`Delete ${projectTitle}`}
        >
          <TrashIcon />
        </IconButton>
      </AlertDialog.Trigger>

      <AlertDialog.Content maxWidth="420px">
        <AlertDialog.Title>
          Delete project “{projectTitle}”?
        </AlertDialog.Title>

        <AlertDialog.Description>
          This action cannot be undone.
        </AlertDialog.Description>

        <Flex justify="end" gap="3" mt="5">
          <AlertDialog.Cancel>
            <Button
              type="button"
              variant="soft"
              color="gray"
              disabled={isPending}
            >
              Cancel
            </Button>
          </AlertDialog.Cancel>

          <Button
            color="red"
            type="button"
            disabled={isPending}
            loading={isPending}
            onClick={handleDelete}
          >
            Delete
          </Button>
        </Flex>
      </AlertDialog.Content>
    </AlertDialog.Root>
  );
}
