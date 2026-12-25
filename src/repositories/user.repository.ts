import { prisma } from "@/lib/prisma";
import { Role, User } from "@prisma/client";
import { logger } from "@/lib/logger";

export interface CreateUserData {
  supabaseUid: string;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
}

export class UserRepository {
  /**
   * Finds a user by their Supabase Auth UID.
   */
  async findBySupabaseUid(supabaseUid: string): Promise<User | null> {
    try {
      return await prisma.user.findUnique({
        where: { supabaseUid },
      });
    } catch (error) {
      logger.error("Failed to find user by Supabase identity");
      throw error;
    }
  }

  /**
   * Finds a user by email address.
   */
  async findByEmail(email: string): Promise<User | null> {
    try {
      return await prisma.user.findUnique({
        where: { email: email.toLowerCase().trim() },
      });
    } catch (error) {
      logger.error("Failed to find user by email");
      throw error;
    }
  }

  /**
   * Finds a user by internal database ID.
   */
  async findById(id: string): Promise<User | null> {
    try {
      return await prisma.user.findUnique({
        where: { id },
      });
    } catch (error) {
      logger.error("Failed to find user by ID");
      throw error;
    }
  }

  /**
   * Finds a user by internal ID with associated addresses, complete orders, and counts.
   * Only immutable verified user ownership grants access to orders.
   */
  async findByIdWithDetails(id: string) {
    try {
      const user = await prisma.user.findUnique({
        where: { id },
        include: {
          addresses: {
            where: { deletedAt: null },
            orderBy: [{ isDefaultShipping: "desc" }, { createdAt: "desc" }],
          },
          _count: {
            select: {
              orders: true,
              reviews: true,
            },
          },
        },
      });

      if (!user) return null;

      const orders = await prisma.order.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        select: {
          id: true, orderNumber: true, status: true, totalAmount: true, createdAt: true,
          items: { select: {
            id: true, productTitle: true, variantTitle: true, sku: true,
            sellingPrice: true, unitPrice: true, totalPrice: true, quantity: true, imageUrlSnapshot: true,
          } },
        },
      });

      return {
        ...user,
        orders,
        _count: {
          ...user._count,
          orders: orders.length,
        },
      };
    } catch (error) {
      logger.error("Failed to retrieve user details");
      throw error;
    }
  }

  /**
   * Creates a new customer record.
   * SECURITY: Always defaults to Role.CUSTOMER to prevent privilege escalation.
   */
  async createCustomer(data: CreateUserData): Promise<User> {
    return prisma.user.create({
      data: {
        supabaseUid: data.supabaseUid,
        email: data.email.toLowerCase().trim(),
        firstName: data.firstName || null,
        lastName: data.lastName || null,
        phone: data.phone || null,
        role: Role.CUSTOMER,
        isActive: true,
      },
    });
  }

  /**
   * Updates an existing user's profile details.
   */
  async updateProfile(
    id: string,
    data: { firstName?: string; lastName?: string; phone?: string }
  ): Promise<User> {
    return prisma.user.update({
      where: { id },
      data: {
        firstName: data.firstName,
        lastName: data.lastName,
        phone: data.phone,
      },
    });
  }

  /**
   * Updates user role (Administrative action only).
   */
  async updateRole(id: string, role: Role): Promise<User> {
    return prisma.user.update({
      where: { id },
      data: { role },
    });
  }

  /**
   * Toggles account active status (Deactivate / Reactivate).
   */
  async setActiveStatus(id: string, isActive: boolean): Promise<User> {
    return prisma.user.update({
      where: { id },
      data: { isActive },
    });
  }

  /**
   * Soft deletes a user account.
   */
  async softDelete(id: string): Promise<User> {
    return prisma.user.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        isActive: false,
      },
    });
  }
}

export const userRepository = new UserRepository();
