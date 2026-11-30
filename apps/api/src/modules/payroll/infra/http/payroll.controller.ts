import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { unwrapOrThrowHttp } from '../../../../shared/infra/http-result';
import { AuthenticatedUser } from '../../../security/domain/auth.types';
import {
  CurrentUser,
  RequirePermission,
} from '../../../security/infra/http/decorators/security.decorators';
import {
  CommissionStatement,
  PayrollUseCase,
} from '../../application/payroll.use-case';
import {
  CreateEmployeeDto,
  CreateEmployeeLoanDto,
  GeneratePrePayrollDto,
  RecordAttendanceDto,
  UpdatePrePayrollSlipDto,
} from './dto/payroll.dto';

@ApiTags('Módulo 6 — Nómina, Asistencia y Comisiones')
@ApiBearerAuth()
@Controller('payroll')
export class PayrollController {
  constructor(private readonly payroll: PayrollUseCase) {}

  @Post('employees')
  @RequirePermission('payroll.management', 'C')
  @ApiOperation({ summary: 'Registrar empleado y reglas de comisión (RF-25, RF-26)' })
  async createEmployee(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateEmployeeDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.payroll.createEmployee(actor, dto, req.ip),
    );
  }

  @Get('employees')
  @RequirePermission('payroll.management', 'L')
  @ApiOperation({ summary: 'Listar personal (restringido a ficha propia para roles operativos)' })
  listEmployees(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('branchId') branchId?: string,
  ) {
    return this.payroll.listEmployees(actor, branchId);
  }

  @Post('attendance')
  @RequirePermission('payroll.management', 'C')
  @ApiOperation({ summary: 'Registrar marcación de asistencia, horas extras o novedad (RF-25)' })
  async recordAttendance(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: RecordAttendanceDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.payroll.recordAttendance(actor, dto, req.ip),
    );
  }

  @Post('loans')
  @RequirePermission('payroll.management', 'C')
  @ApiOperation({ summary: 'Registrar préstamo o vale interno con plan de cuotas (RF-27)' })
  async createLoan(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateEmployeeLoanDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.payroll.createEmployeeLoan(actor, dto, req.ip),
    );
  }

  @Get('employees/:employeeId/commissions')
  @RequirePermission('payroll.management', 'L')
  @ApiOperation({
    summary: 'Liquidar comisiones por vendedor (sobre facturado o recaudado neto descontando NC) (RF-26)',
  })
  async getCommissions(
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ): Promise<CommissionStatement> {
    return unwrapOrThrowHttp(
      await this.payroll.calculateEmployeeCommissions(
        employeeId,
        new Date(startDate),
        new Date(endDate),
      ),
    );
  }

  @Post('periods/pre-payroll')
  @RequirePermission('payroll.management', 'C')
  @ApiOperation({
    summary: 'Generar pre-nómina con horas extras, comisiones netas y tope legal de deducciones (RF-27)',
  })
  async generatePrePayroll(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: GeneratePrePayrollDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.payroll.generatePrePayroll(actor, dto, req.ip),
    );
  }

  @Put('slips/:slipId')
  @RequirePermission('payroll.management', 'E')
  @ApiOperation({ summary: 'Editar deducciones autorizadas en pre-nómina antes del cierre (RF-27)' })
  async updateSlip(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('slipId', ParseUUIDPipe) slipId: string,
    @Body() dto: UpdatePrePayrollSlipDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.payroll.updatePrePayrollSlip(actor, slipId, dto, req.ip),
    );
  }

  @Post('periods/:payrollPeriodId/close')
  @RequirePermission('payroll.management', 'A')
  @ApiOperation({
    summary: 'Cerrar nómina: amortiza préstamos, causa gasto en Egresos y genera plano bancario CSV (RF-27)',
  })
  async closePeriod(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('payrollPeriodId', ParseUUIDPipe) payrollPeriodId: string,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.payroll.closePayrollPeriod(actor, payrollPeriodId, req.ip),
    );
  }
}