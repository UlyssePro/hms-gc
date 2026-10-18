import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";

export type UserWithRole = Prisma.UserGetPayload<{}>;

type CreateUserInput = Omit<Prisma.UserCreateInput, "createdAt" | "updatedAt">;
type UpdateUserInput = Omit<Prisma.UserUpdateInput, "createdAt" | "updatedAt">;

export async function getUsers(): Promise<UserWithRole[]> {
  return await prisma.user.findMany({
    orderBy: { createdAt: "desc" },
  });
}

export async function getUserById(id: string): Promise<UserWithRole | null> {
  return await prisma.user.findUnique({
    where: { id },
  });
}

export async function getUserByEmail(email: string): Promise<UserWithRole | null> {
  return await prisma.user.findFirst({
    where: { email },
  });
}

export async function createUser(data: CreateUserInput): Promise<UserWithRole> {
  return await prisma.user.create({
    data,
  });
}

export async function updateUser(
  id: string,
  data: UpdateUserInput,
): Promise<UserWithRole> {
  return await prisma.user.update({
    where: { id },
    data,
  });
}

export async function deleteUser(id: string): Promise<UserWithRole> {
  return await prisma.user.delete({
    where: { id },
  });
}