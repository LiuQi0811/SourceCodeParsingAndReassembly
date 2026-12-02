// 生成物分层的护栏：手写层默认必须原样转发生成物，
// 页面从 @tdesignui/demo-domain 拿到的就是这条链（index → 手写层 → .gen）。
import { describe, expect, it } from 'vitest';
import * as generated from './tickets.gen';
import * as generatedStore from './tickets-store.gen';
import * as layer from './tickets';
import * as layerStore from './tickets-store';
import * as domain from './index';

describe('生成物分层', () => {
  it('手写层默认原样转发生成物的实现', () => {
    expect(layer.validateTicketDraft).toBe(generated.validateTicketDraft);
    expect(layer.TICKET_CATALOG).toBe(generated.TICKET_CATALOG);
    expect(layerStore.ticketListStore).toBe(generatedStore.ticketListStore);
  });

  it('领域入口导出的还是同一份实例，页面拿不到第二个 store', () => {
    expect(domain.ticketListStore).toBe(generatedStore.ticketListStore);
    expect(domain.customerListStore).toBeTypeOf('object');
  });
});
