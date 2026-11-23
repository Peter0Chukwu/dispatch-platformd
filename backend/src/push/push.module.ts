import { Global, Module } from '@nestjs/common';
import { PushService } from './push.service';
import { PushController } from './push.controller';

/**
 * Global for the same reason messaging is: the dispatcher, the chat service and
 * anything else that has something to say to a rider should not have to import a
 * module to say it.
 */
@Global()
@Module({
  controllers: [PushController],
  providers: [PushService],
  exports: [PushService],
})
export class PushModule {}
