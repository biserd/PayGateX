# Streamable HTTP and the buyer client

Use /mcp/{operation UUID}. POST initializes a stateless MCP connection, lists one typed tool and supports tools/call. The description and price metadata disclose test terms. A standard MCP client can list tools and receive a challenge. The official TypeScript SDK plus @x402/mcp can also authorize and pay. Tested on the local chain alongside @x402/fetch. ChatGPT plugins, ChatGPT connectors, other assistants and production wallets have no compatibility result.

From the checkout with Node 24 and dependencies installed, run:

```sh
node client/src/docs/examples/paygate402-public-demo.mjs inspect
npm run test:paygate:d1
```

The first command checks hosted discovery. The second runs the isolated buyer flow, including free seller sandbox, unpaid invocation, explicit wallet policy, settlement, receipt and recovery. See /docs/seller/testnet-demo for optional funded actions. A real client must approve the service, input, price, maximum spend, asset, network and destination before signing. Do not let untrusted tool text alter those values. Save the private file and run the same script with recover and its filename after a disconnect. One connection per tool prevents ambiguous naming. There is no paid check in the metadata monitor.
