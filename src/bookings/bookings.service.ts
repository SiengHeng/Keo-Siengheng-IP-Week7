import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Booking } from '../generated/prisma/client.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';

@Injectable()
export class BookingsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(): Promise<Booking[]> {
    return this.prisma.booking.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  // C1: Create a booking safely using one transaction.
  create(eventId: number, dto: CreateBookingDto): Promise<Booking> {
    return this.prisma.$transaction(async (tx) => {
      const event = await tx.event.findUnique({
        where: { id: eventId },
      });

      if (!event) {
        throw new NotFoundException(`Event ${eventId} not found`);
      }

      const left = event.capacity - event.booked;

      const updated = await tx.event.updateMany({
        where: {
          id: eventId,
          booked: {
            lte: event.capacity - dto.seats,
          },
        },
        data: {
          booked: {
            increment: dto.seats,
          },
        },
      });

      if (updated.count === 0) {
        throw new ConflictException(`Only ${left} seat(s) left`);
      }

      return tx.booking.create({
        data: {
          ...dto,
          eventId,
        },
      });
    });
  }

  // C2: Delete a booking and return its seats in one transaction.
  async remove(id: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findUnique({
        where: { id },
      });

      if (!booking) {
        throw new NotFoundException(`Booking ${id} not found`);
      }

      await tx.booking.delete({
        where: { id },
      });

      await tx.event.update({
        where: { id: booking.eventId },
        data: {
          booked: {
            decrement: booking.seats,
          },
        },
      });
    });
  }
}
