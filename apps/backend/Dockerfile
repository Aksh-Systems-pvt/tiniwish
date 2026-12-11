# Multi-stage production build for Medusa v2 Backend
FROM node:22-alpine AS base
WORKDIR /app
RUN apk add --no-cache libc6-compat python3 make g++

# Dependencies stage
FROM base AS dependencies
COPY package.json package-lock.json* ./
COPY apps/backend/package.json ./apps/backend/
COPY packages/akshpay/package.json ./packages/akshpay/
COPY packages/shared/package.json ./packages/shared/
RUN npm install --workspace=backend --workspace=akshpay --workspace=@tiniwish/shared

# Builder stage
FROM base AS builder
COPY . .
RUN npm --workspace=backend run build

# Runner stage
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=9000

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 medusa

COPY --from=builder /app/apps/backend ./apps/backend
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json

USER medusa

EXPOSE 9000

CMD ["npm", "--workspace=backend", "run", "start"]
