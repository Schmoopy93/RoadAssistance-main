import { prisma } from "./client.js";

export async function createRating(
  requestId: string,
  fromUserId: string,
  toUserId: string,
  score: number,
  comment?: string
) {
  return prisma.rating.create({
    data: { requestId, fromUserId, toUserId, score, comment }
  });
}
