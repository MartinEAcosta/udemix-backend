import { ModuleDatasource } from '../../domain/datasources/module-datasource';
import { CreateModuleDto } from '../../domain/dtos/module/create-module.dto';
import { ModuleEntity } from '../../domain/entities/module.entity';
import { ModuleRepository } from '../../domain/repository/module-repository';
import { UpdateModuleDto } from '../../domain/dtos/module/update-module.dto';
import { TransactionSession } from '../../domain/services/UnitOfWork';
import { ModuleResponsePopulatedDto } from '../../domain/dtos/module/module.response.dto';
import { mapSkippingInvalid } from '../helpers/map-skipping-invalid';
import { LoggerPlugin } from '../../domain/services';

export class ModuleRepositoryImpl implements ModuleRepository{

    constructor(
        private readonly moduleDatasource : ModuleDatasource,
        private readonly logger : LoggerPlugin,
    ) { }
    
    async createModule( createModuleDto : CreateModuleDto ) : Promise<ModuleEntity> {
        try{
            const moduleCreated = await this.moduleDatasource.createModule( createModuleDto );
            
            return ModuleEntity.fromObject( moduleCreated );
        }
        catch(error){
            throw error;
        }
    }
    
    async updateModule( updateModuleDto : UpdateModuleDto ) : Promise<ModuleEntity | null> {
        try{
            const moduleUpdated = await this.moduleDatasource.updateModule( updateModuleDto );
            
            return  moduleUpdated ? ModuleEntity.fromObject( moduleUpdated ) : null;
        }
        catch(error){
            throw error;
        }
    }
    
    async deleteModule( id : string ) : Promise<boolean> {
        try{
            const hasDeleted = await this.moduleDatasource.deleteModule( id );
            
            return hasDeleted;
        }
        catch(error){
            throw error;
        }
    }
    
    async addLessonToModule( id_lesson : string , module : ModuleEntity , ts ?: TransactionSession ) : Promise<boolean> {
        try{
            const hasAdded = await this.moduleDatasource.addLessonToModule( id_lesson , module , ts );
            
            return hasAdded;
        }
        catch(error){
            throw error;
        }
    }

    async findAllModules(): Promise<ModuleEntity[]> {
        try{
            const modules = await this.moduleDatasource.findAllModules();

            return mapSkippingInvalid( modules , ModuleEntity.fromObject , 'findAllModules' , this.logger );
        }
        catch(error){
            throw error;
        }
    }

    async findModulesByCourseId( id_course : string ) : Promise<ModuleEntity[]> {
        try{
            const modules = await this.moduleDatasource.findModulesByCourseId( id_course );

            // Sin tolerancia a propósito: estos módulos componen el currículum, y el
            // front deriva de ahí `total_lessons` y el progreso. Descartar uno no da
            // una respuesta parcial, da una incorrecta —un total menor corre todos los
            // porcentajes sin que nadie se entere—. Mismo criterio que
            // `computeModuleStats` del front, que devuelve `null` antes que un total
            // parcial.
            return modules.map( ModuleEntity.fromObject );
        }
        catch(error){
            throw error;
        }
    }

        async findModulesByCourseIdPopulated( id_course : string ) : Promise<ModuleResponsePopulatedDto[]> {
        try{
            const modules = await this.moduleDatasource.findModulesByCourseIdPopulated( id_course );
    
            return modules;
        }
        catch(error){
            throw error;
        }
    }

    async findModuleById( id : string ) : Promise<ModuleEntity | null> {
        try{
            const module = await this.moduleDatasource.findModuleById( id );

            return module ? ModuleEntity.fromObject( module ) : null;
        }
        catch(error){
            throw error;
        }
    }
    
}