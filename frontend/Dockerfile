# --- Stage 1: build ---
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG VITE_API_URL=http://localhost:3000/api
ARG VITE_USER_ID=4
ENV VITE_API_URL=$VITE_API_URL VITE_USER_ID=$VITE_USER_ID
RUN npm run build

# --- Stage 2: serve ---
FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80