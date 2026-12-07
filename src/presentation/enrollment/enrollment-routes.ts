import { Router } from 'express';

import { DependencyContainer } from '../dependency-container';

export class EnrollmentRouter { 

    static get routes() : Router {

        const router = Router();

        const { enrollmentController, authMiddleware } = DependencyContainer.getInstance();

        router.get(
            '/',
            [ authMiddleware.validateJWT, authMiddleware.validatePermissions(['admin']) ],
            enrollmentController.findAllEnrollments
        );

        // Antes de '/:id_enrollment' para que el segmento extra no se coma como id.
        router.get(
            '/:id_enrollment/resume',
            [ authMiddleware.validateJWT ],
            enrollmentController.findResumeLessonForEnrollment
        );

        router.get(
            '/:id_enrollment',
            [ authMiddleware.validateJWT ],
            enrollmentController.findEnrollmentPopulatedById
        );

        router.get(
            '/user/:id_user',
            [ authMiddleware.validateJWT ],
            enrollmentController.findEnrollmentsByUserId
        );

        router.get(
            '/user/:id_user/course/:id_course',
            [ authMiddleware.validateJWT ],
            enrollmentController.findEnrollmentByUserIdAndCourseId
        );

        router.post(
            '/new',
            [ authMiddleware.validateJWT ],
            enrollmentController.enrollUserInCourse
        );

        // El recurso es la lista de lecciones completadas de la inscripción: PUT la modifica,
        // DELETE le saca una. Los dos reciben { id_course , id_lesson } en el body.
        router.put(
            '/completed-lessons',
            [ authMiddleware.validateJWT ],
            enrollmentController.markLessonAsCompleted
        );

        router.delete(
            '/completed-lessons',
            [ authMiddleware.validateJWT ],
            enrollmentController.unmarkLessonAsCompleted
        );

        return router;
    }

}