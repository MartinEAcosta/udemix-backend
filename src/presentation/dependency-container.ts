import { envs } from "../config";
import { AuthController } from "./auth/auth-controller";
import { CategoryController } from "./category/category-controller";
import { CourseController } from "./course/course-controller";
import { EmailController } from "./auth/email-controller";
import { EnrollmentController } from "./enrollment/enrollment-controller";
import { FileController } from "./file/file-controller";
import { LessonController } from "./lesson/lesson-controller";
import { ModuleController } from "./module/module.controller";
import { AuthMiddleware, FileMiddleware, PaymentMiddleware, RequestContextMiddleware } from "./middlewares";
import { MailerService , Encrypter , FileStorage , PaymentService, TokenManager , UnitOfWork, LoggerPlugin } from "../domain/services";
import { MongooseUnitOfWork } from "../data/mongoose-unit-of-work";
import { BcryptAdapter , CloudinaryAdapter , EmailSenderAdapter , JwtAdapter , WinstonAdapter } from "../config/adapters";
import { AuthRepository, CategoryRepository, CourseRepository, EnrollmentRepository, FileRepository , LessonRepository, ModuleRepository } from "../domain/repository";
import { AuthRepositoryImpl, CategoryRepositoryImpl, CourseRepositoryImpl, EnrollmentRepositoryImpl, FileRepositoryImpl, LessonRepositoryImpl, ModuleRepositoryImpl } from "../infraestructure/repositories";
import { AuthDatasourceImpl, CategoryDataSourceImpl, CourseDatasourceImpl, EnrollmentDatasourceImpl, FileDatasourceImpl, LessonDatasourceImpl, ModuleDatasourceImpl } from "../infraestructure/datasources";
import { PaymentRepository } from "../domain/repository/payment-repository";
import { PaymentController } from "./payment/payment-controller";
import { MercadoPagoAdapter } from "../config/adapters/mercadopago-adapter";
import { PaymentRepositoryImpl } from '../infraestructure/repositories/payment-repository-impl';
import { PaymentDataSourceImpl } from "../infraestructure/datasources/payment-datasource-impl";
import { OrderRepository } from "../domain/repository/order-repository";
import { OrderController } from "./order/order-controller";
import { OrderRepositoryImpl } from "../infraestructure/repositories/order-repository-impl";
import { OrderDataSourceImpl } from "../infraestructure/datasources/order-datasource-impl";
import { SocialAuthProvider } from "../domain/services/SocialAuthProvider";
import { GoogleAdapter } from "../config/adapters/google.adapter";
import { SingleUseTokenRepository } from "../domain/repository/single-use-token-repository";
import { SingleUseTokenRepositoryImpl } from "../infraestructure/repositories/single-use-token-repository-impl";
import { SingleUseTokenDatasourceImpl } from "../infraestructure/datasources/single-use-token-datasource-impl";
import { LessonCommentRepository } from "../domain/repository/lesson-comment-repository";
import { LessonCommentRepositoryImpl } from "../infraestructure/repositories/lesson-comment-repository-impl";
import { LessonCommentDatasourceImpl } from "../infraestructure/datasources/lesson-comment-datasource-impl";
import { LessonCommentController } from "./lesson-comment/lesson-comment-controller";
import { LessonAccessPolicy } from "../domain/policies/lesson-access-policy";
import { HandlerResponses } from "./helpers/handler-responses";


export class DependencyContainer {

    private static instance : DependencyContainer | null = null; 

    readonly responses : HandlerResponses;

    //* Middlewares
    readonly authMiddleware : AuthMiddleware;
    readonly fileMiddleware   : FileMiddleware;
    readonly paymentMiddleware : PaymentMiddleware;
    readonly requestContextMiddleware : RequestContextMiddleware;

    //* Controladores
    readonly authController       : AuthController;
    readonly categoryController   : CategoryController;
    readonly courseController     : CourseController;
    readonly emailController      : EmailController;
    readonly enrollmentController : EnrollmentController;
    readonly fileController       : FileController;
    readonly lessonController     : LessonController;
    readonly lessonCommentController : LessonCommentController;
    readonly moduleController     : ModuleController;
    readonly paymentController    : PaymentController;
    readonly orderController      : OrderController;

    //* Repositorios
    readonly authRepository       : AuthRepository;
    readonly categoryRepository   : CategoryRepository;
    readonly courseRepository     : CourseRepository;
    readonly enrollmentRepository : EnrollmentRepository;
    readonly fileRepository       : FileRepository;
    readonly lessonRepository     : LessonRepository;
    readonly lessonCommentRepository : LessonCommentRepository;
    readonly moduleRepository     : ModuleRepository;
    readonly paymentRepository    : PaymentRepository
    readonly orderRepository      : OrderRepository;
    readonly singleUseTokenRepository : SingleUseTokenRepository;

    //* Policies (reglas de dominio que dependen de repositorios)
    readonly lessonAccessPolicy : LessonAccessPolicy;

    //* Services 
    readonly mailerService : MailerService;
    readonly encrypter    : Encrypter;
    readonly fileStorage : FileStorage;
    readonly tokenManager : TokenManager;
    readonly unitOfWork : UnitOfWork;
    readonly paymentService : PaymentService;
    readonly googleAuthClient : SocialAuthProvider;
    readonly logger : LoggerPlugin;
    

    private constructor( ) {
        this.logger = WinstonAdapter.createInstance( envs.LOG_LEVEL , envs.LOG_FORMAT );
        this.responses = new HandlerResponses(this.logger);

        this.mailerService = new EmailSenderAdapter(
                                                        envs.MAILER_SERVICE,
                                                        envs.MAILER_EMAIL,
                                                        envs.MAILER_SECRET_KEY,
                                                        envs.FRONTEND_BASE_URL,
        );
        this.encrypter      = new BcryptAdapter();
        this.fileStorage    = new CloudinaryAdapter();
        this.tokenManager   = new JwtAdapter();
        this.unitOfWork     = new MongooseUnitOfWork();
        this.paymentService = new MercadoPagoAdapter(
                                                        envs.MERCADOPAGO_ACCESS_TOKEN
        );
        this.googleAuthClient = new GoogleAdapter( envs.GOOGLE_AUTH_CLIENT_ID );

        this.authRepository       = new AuthRepositoryImpl( new AuthDatasourceImpl() );
        this.categoryRepository   = new CategoryRepositoryImpl( new CategoryDataSourceImpl() , this.logger );
        this.courseRepository     = new CourseRepositoryImpl( new CourseDatasourceImpl() , this.logger );
        this.enrollmentRepository = new EnrollmentRepositoryImpl( new EnrollmentDatasourceImpl() , this.logger );
        this.fileRepository       = new FileRepositoryImpl( new FileDatasourceImpl( this.fileStorage ) );
        this.lessonRepository     = new LessonRepositoryImpl( new LessonDatasourceImpl() );
        this.lessonCommentRepository = new LessonCommentRepositoryImpl( new LessonCommentDatasourceImpl() );
        this.moduleRepository     = new ModuleRepositoryImpl( new ModuleDatasourceImpl() , this.logger );
        this.paymentRepository    = new PaymentRepositoryImpl( new PaymentDataSourceImpl( this.paymentService ) );
        this.orderRepository      = new OrderRepositoryImpl( new OrderDataSourceImpl( this.paymentService ) );
        this.singleUseTokenRepository = new SingleUseTokenRepositoryImpl( new SingleUseTokenDatasourceImpl() );

        this.lessonAccessPolicy   = new LessonAccessPolicy( this.lessonRepository , this.courseRepository , this.enrollmentRepository );

        this.authMiddleware       = new AuthMiddleware( this.tokenManager , this.authRepository , this.responses );
        this.fileMiddleware       = new FileMiddleware( this.responses );
        this.paymentMiddleware    = new PaymentMiddleware( this.responses );
        this.requestContextMiddleware = new RequestContextMiddleware();
        

        this.authController       = new AuthController( this.authRepository, this.encrypter , this.tokenManager , this.googleAuthClient , this.mailerService , this.singleUseTokenRepository , this.responses );
        this.categoryController   = new CategoryController( this.categoryRepository , this.responses );
        this.courseController     = new CourseController( this.courseRepository , this.categoryRepository , this.moduleRepository , this.enrollmentRepository , this.responses );
        this.emailController      = new EmailController( this.authRepository , this.mailerService , this.tokenManager , this.singleUseTokenRepository , this.responses );
        this.enrollmentController = new EnrollmentController( this.enrollmentRepository , this.authRepository , this.courseRepository , this.lessonRepository , this.moduleRepository , this.unitOfWork , this.responses );
        this.fileController       = new FileController( this.fileRepository , this.courseRepository , this.lessonRepository , this.authRepository , this.responses );
        this.lessonController     = new LessonController( this.lessonRepository , this.moduleRepository , this.courseRepository , this.enrollmentRepository , this.unitOfWork , this.lessonCommentRepository , this.responses );
        this.lessonCommentController = new LessonCommentController( this.lessonCommentRepository , this.courseRepository , this.lessonAccessPolicy , this.unitOfWork , this.responses );
        this.moduleController     = new ModuleController( this.moduleRepository , this.courseRepository , this.responses );
        this.paymentController    = new PaymentController( this.paymentRepository , this.courseRepository , this.responses );
        this.orderController      = new OrderController( this.orderRepository , this.paymentRepository , this.courseRepository , this.enrollmentRepository, this.authRepository , this.responses );
    }

    public static getInstance() : DependencyContainer {
        if (!this.instance) {
            this.instance = new DependencyContainer();
        }
        return this.instance;
    }
}