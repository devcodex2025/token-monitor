import { safeErrorDetails } from '@/lib/safeError';
import { NextRequest } from 'next/server';
import { TransactionParser } from '@/lib/transactionParser';
import { WebSocketTransformer } from '@/lib/websocketTransformer';
import { getHeliusApiKeyFromRequest } from '@/lib/heliusKey';
import { resolveMonitorHeliusKey } from '@/lib/monitorHeliusAccess';
import { validateSolanaAddress } from '@/lib/utils';

function terminalStreamError(req: NextRequest, details: { message: string; code?: string; needsApiKey?: boolean }) {
  return new Response(req.signal.aborted ? null : `data: ${JSON.stringify({ type: 'error', ...details })}\n\n`, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'private, no-store' },
  });
}

export async function GET(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  const tokenAddress = searchParams.get('token');
  if (!tokenAddress || !validateSolanaAddress(tokenAddress)) {
    return new Response('Valid Solana token address required', { status: 400 });
  }

  const apiKey = await resolveMonitorHeliusKey(req);
  if (apiKey instanceof Response) return apiKey;
  if (!apiKey) {
    return terminalStreamError(req, { message: 'Helius API key not configured', needsApiKey: true });
  }
  if (process.env.HELIUS_MONITOR_TRANSPORT !== 'enhanced' && !getHeliusApiKeyFromRequest(req)) {
    return terminalStreamError(req, {
      code: 'MONITOR_POLLING_ONLY',
      message: 'The shared Helius key uses transaction history polling.',
    });
  }

  // Set up Server-Sent Events with Helius WebSocket
  const encoder = new TextEncoder();
  let cancelStream: (() => void) | undefined;
  const stream = new ReadableStream({
    start(controller) {
      let isClosed = false;
      let heliusWs: WebSocket | null = null;
      let heartbeat: NodeJS.Timeout | null = null;

      const sendEvent = (data: any) => {
        if (isClosed) return;
        try {
          const message = `data: ${JSON.stringify(data)}\n\n`;
          controller.enqueue(encoder.encode(message));
        } catch (err) {
          cleanup();
        }
      };

      const closeSocket = (socket: WebSocket) => {
        socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
        if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
          socket.close();
        }
      };

      const onAbort = () => cleanup();
      const cleanup = (cancelled = false) => {
        if (isClosed) return;
        isClosed = true;
        cancelStream = undefined;
        req.signal.removeEventListener('abort', onAbort);
        
        if (heartbeat) clearInterval(heartbeat);
        
        if (heliusWs) {
          closeSocket(heliusWs);
          heliusWs = null;
        }
        
        if (!cancelled) controller.close();
      };

      // Reusable handler for processing transactions
      const processTransaction = async (result: any) => {
        const t0 = performance.now();
        
        if (result.transaction) {
          // Transform WebSocket format to Enhanced format locally
          const enhanced = WebSocketTransformer.transform(result);
          
          if (!enhanced) return;
          
          const t2 = performance.now();
          
          // Parse transaction
          const parsed = TransactionParser.parse(enhanced, tokenAddress);
          
          if (parsed) {
            const t3 = performance.now();
            
            const eventData = {
              type: 'transaction',
              transaction: parsed,
              _timing: {
                transform: Math.round(t2 - t0),
                parse: Math.round(t3 - t2),
                total: Math.round(t3 - t0)
              },
              _source: 'websocket'
            };
            
            sendEvent(eventData);

            console.log(`⚡ WebSocket TX: ${parsed.type} ${parsed.solAmount} SOL in ${Math.round(t3 - t0)}ms`);
          }
        }
      };

      // Create WebSocket connection for this client
      const connectHeliusWebSocket = () => {
        const wsUrl = `wss://mainnet.helius-rpc.com/?api-key=${apiKey}`;
        
        console.log(`🔌 Connecting to Helius WebSocket for ${tokenAddress.slice(0, 8)}...`);
        
        let socket: WebSocket;
        try {
          socket = new WebSocket(wsUrl);
          console.log('✅ WebSocket object created successfully');
        } catch (e) {
          console.error('Failed to create Helius WebSocket');
          sendEvent({ type: 'error', message: 'Failed to create WebSocket connection' });
          cleanup();
          return;
        }

        if (isClosed) {
          closeSocket(socket);
          return;
        }
        heliusWs = socket;

        socket.onopen = () => {
          if (isClosed) return;
          console.log(`🔌 WebSocket connected for ${tokenAddress.slice(0, 8)}...`);
          
          if (socket.readyState === WebSocket.OPEN) {
            // Subscribe to transactions
            socket.send(JSON.stringify({
              jsonrpc: '2.0',
              id: 1,
              method: 'transactionSubscribe',
              params: [
                { failed: false, accountInclude: [tokenAddress] },
                {
                  commitment: 'confirmed',
                  encoding: 'jsonParsed',
                  transactionDetails: 'full',
                  maxSupportedTransactionVersion: 0
                }
              ]
            }));


          }
        };

        socket.onmessage = async (event) => {
          if (isClosed) return;
          try {
            const dataStr = typeof event.data === 'string' ? event.data : new TextDecoder().decode(event.data as ArrayBuffer);
            const response = JSON.parse(dataStr);
            
            // The websocket being open does not mean the subscription succeeded.
            if (response.id === 1 && response.error) {
              sendEvent({ type: 'error', message: 'Helius rejected the transaction subscription. Check the provider plan and key.' });
              cleanup();
              return;
            }
            if (response.id === 1 && response.result !== undefined) {
              sendEvent({ type: 'connected', message: 'Helius transaction subscription active', tokenAddress: tokenAddress.slice(0, 8) + '...' });
              return;
            }

            // Handle transaction notification
            if (response.params?.result) {
              await processTransaction(response.params.result);
            }
          } catch (error) {
            console.error('WebSocket message error:', safeErrorDetails(error));
          }
        };

        socket.onerror = socket.onclose = () => {
          if (isClosed) return;
          sendEvent({ type: 'error', message: 'Helius WebSocket unavailable' });
          cleanup();
        };
      };

      if (req.signal.aborted) {
        controller.close();
        return;
      }
      cancelStream = () => cleanup(true);
      req.signal.addEventListener('abort', onAbort);

      // Send initial connection confirmation
      sendEvent({ 
        type: 'connecting', 
        message: 'Connecting to Helius WebSocket...',
        tokenAddress: tokenAddress.slice(0, 8) + '...'
      });

      // Send heartbeat every 15s to keep SSE connection alive
      heartbeat = setInterval(() => {
        sendEvent({ type: 'heartbeat', timestamp: Date.now() });
      }, 15000);

      // Start only after the cleanup timer is registered.
      connectHeliusWebSocket();
    },
    cancel() {
      cancelStream?.();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  });
}


export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
