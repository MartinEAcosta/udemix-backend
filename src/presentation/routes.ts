import { Router } from "express";
import { AuthRouter } from "./auth/auth-routes";
import { CategoryRouter } from "./category/category-routes";
import { CourseRouter } from "./course/course-routes";
import { EnrollmentRouter } from "./enrollment/enrollment-routes";
import { FileRouter } from "./file/file-routes";
import { LessonRouter } from "./lesson/lesson-routes";
import { ModuleRouter } from "./module/module.routes";
import { PaymentRouter } from "./payment/payment-routes";
import { OrderRouter } from "./order/order-routes";
import { LessonCommentRouter } from "./lesson-comment/lesson-comment-routes";
import { DependencyContainer } from "./dependency-container";

export class AppRoutes {

    static get routes() : Router {

        const router = Router();

        const { requestContextMiddleware } = DependencyContainer.getInstance();

        // Primero de la cadena: abre el contexto del request para que todo lo que pase
        // después —incluido `handleError`— pueda estampar el `request_id` en el log.
        router.use( requestContextMiddleware.assignRequestId );

        // Sonda de liveness para la plataforma de hosting: responde 200 mientras el
        // proceso pueda atender. A propósito **no** consulta la base — una sonda que
        // falla por un hipo de Mongo hace que la plataforma reinicie un contenedor
        // sano, que es peor que el hipo. Si hace falta readiness, es otro endpoint.
        // Tampoco pasa por `HandlerResponses`: tiene que contestar aunque el contenedor
        // de dependencias esté roto, que es justo cuando más importa.
        router.get( '/health' , ( req , res ) => {
            res.status( 200 ).json({ ok : true , uptime_seconds : Math.round( process.uptime() ) });
        });

        router.use( '/api/auth' , AuthRouter.routes  ) ;
        router.use( '/api/categories' , CategoryRouter.routes );
        router.use( '/api/courses' , CourseRouter.routes );
        router.use( '/api/enrollments' , EnrollmentRouter.routes );
        router.use( '/api/file' , FileRouter.routes );
        router.use( '/api/lessons' , LessonRouter.routes );
        router.use( '/api/modules' , ModuleRouter.routes );
        router.use( '/api/payments' , PaymentRouter.routes );
        router.use( '/api/orders' , OrderRouter.routes );
        router.use( '/api/comments' , LessonCommentRouter.routes );

        return router;
    }
}
