import { Body, Controller, Delete, Get, Headers, Post } from '@nestjs/common';
import { pushSubscriptionSchema, type PushSubscriptionInput } from '@dispatch/shared';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import type { AuthPrincipal } from '../auth/auth.types';
import { PushService } from './push.service';

/**
 * PUSH NOTIFICATIONS — the two routes a browser needs.
 *
 * `key` is deliberately public: the browser cannot subscribe without the VAPID public
 * key, and a public key with no private key sends nothing. The other two require a
 * signed-in user, because a subscription is a way to put a message on someone's phone.
 */
@Controller('notifications/push')
export class PushController {
  constructor(private readonly push: PushService) {}

  /** What the browser needs to subscribe, and whether push is on at all. */
  @Get('key')
  key() {
    return {
      enabled: this.push.enabled,
      publicKey: this.push.publicKey,
      reason: this.push.enabled
        ? null
        : 'Push is not configured on this server (VAPID keys are missing). Riders are reached by the app while it is open.',
    };
  }

  @Post('subscribe')
  async subscribe(
    @CurrentUser() user: AuthPrincipal,
    @Body(new ZodValidationPipe(pushSubscriptionSchema)) input: PushSubscriptionInput,
    @Headers('user-agent') userAgent?: string,
  ) {
    const result = await this.push.subscribe(user.userId, input, userAgent);
    return { ...result, devices: await this.push.countFor(user.userId) };
  }

  @Delete('subscribe')
  async unsubscribe(
    @CurrentUser() user: AuthPrincipal,
    @Body(new ZodValidationPipe(pushSubscriptionSchema)) input: PushSubscriptionInput,
  ) {
    const result = await this.push.unsubscribe(user.userId, input.endpoint);
    return { ...result, devices: await this.push.countFor(user.userId) };
  }

  /** "Is my phone set up?" — the settings card reads this on load. */
  @Get('mine')
  async mine(@CurrentUser() user: AuthPrincipal) {
    return { enabled: this.push.enabled, devices: await this.push.countFor(user.userId) };
  }
}
