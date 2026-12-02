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

export class AppRoutes {

    static get routes() : Router {

        const router = Router();
        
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
