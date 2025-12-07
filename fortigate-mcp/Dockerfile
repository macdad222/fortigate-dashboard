FROM node:20-alpine

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install all dependencies (needed for build)
RUN npm install

# Copy source code
COPY . .

# Build TypeScript
RUN npm run build

# Expose port for HTTP wrapper (if needed)
EXPOSE 3001

# Run the MCP server
CMD ["node", "dist/index.js"]

