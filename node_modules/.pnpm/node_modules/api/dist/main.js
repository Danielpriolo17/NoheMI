"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const swagger_1 = require("@nestjs/swagger");
const helmet_1 = __importDefault(require("helmet"));
const app_module_1 = require("./app.module");
async function bootstrap() {
    const app = await core_1.NestFactory.create(app_module_1.AppModule);
    app.use((0, helmet_1.default)());
    app.enableCors({
        origin: process.env.CORS_ORIGINS?.split(',') ?? ['http://localhost:3000'],
        credentials: true,
    });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new common_1.ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
    }));
    const swaggerConfig = new swagger_1.DocumentBuilder()
        .setTitle('NoheMI ERP & POS Ferretero API')
        .setDescription('API RESTful modular de misión crítica (RF-01 a RF-31)')
        .setVersion('1.0.0')
        .addBearerAuth()
        .build();
    const swaggerApp = app;
    const document = swagger_1.SwaggerModule.createDocument(swaggerApp, swaggerConfig);
    swagger_1.SwaggerModule.setup('docs', swaggerApp, document);
    const port = Number(process.env.PORT ?? 3001);
    await app.listen(port);
}
void bootstrap();
//# sourceMappingURL=main.js.map